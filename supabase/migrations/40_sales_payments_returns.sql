-- =====================================================================
-- BADR ERP  |  Migration 40: sales, payments, invoices, returns, customer statements
-- ADDITIVE and re-runnable. Needs migrations 10, 20, 30 and a backup from the last 24 hours.
-- Orders you already have keep their status and totals. The ones already confirmed/shipped/delivered
-- are marked "legacy": they count as sales but never touch the new stock numbers.
-- =====================================================================

-- 0. Safety guard: recent backup required ----------------------------
do $$
declare s text; ts timestamp;
begin
  select schema_name into s from information_schema.schemata
   where schema_name ~ '^backup_[0-9]{8}_[0-9]{4}$' order by schema_name desc limit 1;
  if s is null then
    raise exception 'STOP: لا توجد نسخة احتياطية. شغّل ملف 01_backup_snapshot.sql أولًا. (No backup found. Run the backup first.)';
  end if;
  ts := to_timestamp(substr(s, 8), 'YYYYMMDD_HH24MI')::timestamp;
  if ts < (now() at time zone 'Africa/Cairo') - interval '24 hours' then
    raise exception 'STOP: آخر نسخة احتياطية (%) أقدم من 24 ساعة. شغّل النسخ الاحتياطي مرة أخرى. (Backup older than 24h.)', s;
  end if;
end $$;

-- 1. Orders become full sales records --------------------------------------------
alter table public.orders add column if not exists source          text not null default 'web';
alter table public.orders add column if not exists created_by      uuid;
alter table public.orders add column if not exists created_by_name text;
alter table public.orders add column if not exists paid_amount     numeric(12,2) not null default 0;
alter table public.orders add column if not exists returned_amount numeric(12,2) not null default 0;
alter table public.orders add column if not exists payment_method  text;
alter table public.orders add column if not exists invoice_no      bigint;
alter table public.orders add column if not exists billed_at       timestamptz;
alter table public.orders add column if not exists stock_state     text not null default 'none';
alter table public.orders add column if not exists stock_cycle     int  not null default 0;
alter table public.orders add column if not exists idem_key        text;

do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.orders'::regclass and contype = 'c'
              and (pg_get_constraintdef(oid) like '%status%' or conname in ('orders_source_check','orders_stock_state_check','orders_payment_method_check'))
  loop execute format('alter table public.orders drop constraint %I', c); end loop;
  alter table public.orders add constraint orders_status_check
    check (status in ('pending','confirmed','preparing','shipped','delivered','cancelled'));
  alter table public.orders add constraint orders_source_check check (source in ('web','staff'));
  alter table public.orders add constraint orders_stock_state_check check (stock_state in ('none','deducted','legacy'));
  alter table public.orders add constraint orders_payment_method_check
    check (payment_method is null or payment_method in ('cash','instapay','wallet','bank_transfer','card','cod','other'));
end $$;

create sequence if not exists public.invoice_no_seq start 1001;
create unique index if not exists orders_invoice_no_key on public.orders (invoice_no) where invoice_no is not null;
create unique index if not exists orders_idem_key on public.orders (idem_key) where idem_key is not null;

-- Orders that were already confirmed/shipped/delivered BEFORE this system existed:
-- their stock was never tracked, so it is never deducted or restored for them ("legacy").
-- They still count as sales and get an invoice number.
update public.orders set stock_state = 'legacy', billed_at = created_at
 where status in ('confirmed','shipped','delivered') and billed_at is null and stock_state = 'none';
do $$
declare r record;
begin
  for r in select id from public.orders where billed_at is not null and invoice_no is null order by order_no loop
    update public.orders set invoice_no = nextval('public.invoice_no_seq') where id = r.id;
  end loop;
end $$;

-- Cost of each sold line at the moment of sale (private: profit calculations only).
create table if not exists public.order_item_costs (
  order_item_id uuid primary key references public.order_items (id) on delete cascade,
  unit_cost     numeric(12,4)
);

-- 2. Customer payments -----------------------------------------------------------
create sequence if not exists public.receipt_no_seq start 1;
create table if not exists public.customer_payments (
  id          uuid primary key default gen_random_uuid(),
  receipt_no  bigint not null unique default nextval('public.receipt_no_seq'),
  customer_id uuid not null references public.customers (id) on delete restrict,
  order_id    uuid references public.orders (id) on delete restrict,
  kind        text not null default 'payment' check (kind in ('payment','refund')),
  amount      numeric(12,2) not null check (amount > 0),
  method      text not null default 'cash' check (method in ('cash','instapay','wallet','bank_transfer','card','other')),
  paid_at     timestamptz not null default now(),
  notes       text,
  idem_key    text unique,
  user_id     uuid,
  user_name   text,
  created_at  timestamptz not null default now()
);
create index if not exists customer_payments_customer_idx on public.customer_payments (customer_id, paid_at desc);
create index if not exists customer_payments_order_idx on public.customer_payments (order_id);

create or replace function public.customer_payments_immutable()
returns trigger language plpgsql as $$
begin raise exception 'badr:payment_immutable'; end $$;
drop trigger if exists customer_payments_no_change on public.customer_payments;
create trigger customer_payments_no_change before update or delete on public.customer_payments
  for each row when (pg_trigger_depth() = 0) execute function public.customer_payments_immutable();

create or replace function public.customer_payment_cache()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.order_id is not null then
    perform set_config('badr.order_write', '1', true);
    update public.orders set paid_amount = (
      select coalesce(sum(case kind when 'payment' then amount else -amount end), 0)
        from public.customer_payments where order_id = new.order_id)
     where id = new.order_id;
    perform set_config('badr.order_write', '0', true);
  end if;
  return new;
end $$;
drop trigger if exists customer_payments_cache_trg on public.customer_payments;
create trigger customer_payments_cache_trg after insert on public.customer_payments
  for each row execute function public.customer_payment_cache();

-- internal: write one payment/refund row (callers check permissions first)
create or replace function public._add_customer_payment(
  p_customer uuid, p_order uuid, p_kind text, p_amount numeric, p_method text,
  p_notes text, p_idem text, p_paid_at timestamptz default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_user text;
begin
  if p_idem is not null then
    select id into v_id from public.customer_payments where idem_key = p_idem;
    if found then return v_id; end if;
  end if;
  select coalesce(a.full_name, u.email) into v_user
    from public.admins a left join auth.users u on u.id = a.user_id where a.user_id = auth.uid();
  insert into public.customer_payments (customer_id, order_id, kind, amount, method, paid_at, notes, idem_key, user_id, user_name)
  values (p_customer, p_order, p_kind, p_amount, p_method, coalesce(p_paid_at, now()),
          nullif(btrim(coalesce(p_notes, '')), ''), p_idem, auth.uid(), v_user)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.record_customer_payment(
  p_customer uuid, p_order uuid, p_amount numeric, p_method text default 'cash',
  p_notes text default null, p_idem text default null, p_paid_at timestamptz default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_cust uuid := p_customer;
begin
  if not public.has_perm('payments.record') then raise exception 'badr:forbidden'; end if;
  if p_idem is not null and exists (select 1 from public.customer_payments where idem_key = p_idem) then
    return (select id from public.customer_payments where idem_key = p_idem);
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then raise exception 'badr:amount_invalid'; end if;
  if p_method not in ('cash','instapay','wallet','bank_transfer','card','other') then raise exception 'badr:method_invalid'; end if;
  if p_order is not null then
    select * into o from public.orders where id = p_order for update;
    if not found or o.status = 'cancelled' then raise exception 'badr:order_invalid'; end if;
    if v_cust is null then v_cust := o.customer_id; end if;
    if o.customer_id is distinct from v_cust then raise exception 'badr:order_invalid'; end if;
    if p_amount > o.total - o.returned_amount - o.paid_amount then raise exception 'badr:overpay'; end if;
  end if;
  if not exists (select 1 from public.customers where id = v_cust) then raise exception 'badr:customer_unknown'; end if;
  return public._add_customer_payment(v_cust, p_order, 'payment', p_amount, p_method, p_notes, p_idem, p_paid_at);
end $$;

-- 3. Order integrity + stock rules (they also protect the old admin screen) ---------
-- 3a. Staff may change status / notes / fee / address text directly; everything that carries money
--     or links (totals, customer, payments, stock bookkeeping) only changes through the functions.
create or replace function public.orders_a_guard()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and coalesce(current_setting('badr.order_write', true), '0') <> '1' then
    if to_jsonb(new) - array['status','admin_notes','delivery_fee','total','payment_method','notes','customer_name',
                             'governorate_name','area_name','address','updated_at']
       is distinct from
       to_jsonb(old) - array['status','admin_notes','delivery_fee','total','payment_method','notes','customer_name',
                             'governorate_name','area_name','address','updated_at'] then
      raise exception 'badr:order_locked';
    end if;
    if new.total is distinct from old.total
       and (new.delivery_fee is not distinct from old.delivery_fee) then
      raise exception 'badr:order_locked';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists orders_a_guard_trg on public.orders;
create trigger orders_a_guard_trg before update on public.orders
  for each row execute function public.orders_a_guard();

-- 3b. The total always follows subtotal - discount + delivery fee.
create or replace function public.orders_b_total()
returns trigger language plpgsql as $$
begin
  if new.delivery_fee is distinct from old.delivery_fee then
    if new.delivery_fee is not null and new.delivery_fee < 0 then raise exception 'badr:amount_invalid'; end if;
    new.total := new.subtotal - new.discount_amount + coalesce(new.delivery_fee, 0);
  end if;
  return new;
end $$;
drop trigger if exists orders_b_total_trg on public.orders;
create trigger orders_b_total_trg before update on public.orders
  for each row execute function public.orders_b_total();

-- 3c. Status rules: cancelling needs permission, invoice number on first confirmation.
create or replace function public.orders_c_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'cancelled' then
      if auth.uid() is not null and not public.has_perm('sales.cancel') then raise exception 'badr:forbidden'; end if;
      if old.returned_amount > 0 then raise exception 'badr:order_has_returns'; end if;
    end if;
    if new.status in ('confirmed','preparing','shipped','delivered') and new.billed_at is null then
      new.billed_at := now();
      new.invoice_no := nextval('public.invoice_no_seq');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists orders_c_status_trg on public.orders;
create trigger orders_c_status_trg before update of status on public.orders
  for each row execute function public.orders_c_status();

-- 3d. Stock follows the status, exactly once per direction (idempotent).
create or replace function public.sync_order_stock(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
  r record; m record;
  v_cycle int; v_cost numeric; v_desired boolean;
begin
  select * into o from public.orders where id = p_order for update;
  if not found or o.stock_state = 'legacy' then return; end if;
  v_desired := o.status in ('confirmed','preparing','shipped','delivered');

  if v_desired and o.stock_state = 'none' then
    v_cycle := o.stock_cycle + 1;
    for r in select oi.variant_id, sum(oi.quantity) as qty
               from public.order_items oi where oi.order_id = o.id and oi.variant_id is not null group by 1 loop
      if exists (select 1 from public.inventory i where i.variant_id = r.variant_id and i.track_stock) then
        perform public.apply_stock_movement(r.variant_id, 'sale', -r.qty, 'طلب ' || o.order_code,
                                            null, o.id, null, null, null, null, v_cycle);
      end if;
    end loop;
    insert into public.order_item_costs (order_item_id, unit_cost)
    select oi.id, c.cost_price from public.order_items oi
      left join public.inventory_costs c on c.variant_id = oi.variant_id
     where oi.order_id = o.id
    on conflict (order_item_id) do update set unit_cost = excluded.unit_cost;
    perform set_config('badr.order_write', '1', true);
    update public.orders set stock_state = 'deducted', stock_cycle = v_cycle where id = o.id;
    perform set_config('badr.order_write', '0', true);

  elsif not v_desired and o.stock_state = 'deducted' then
    for m in select sm.variant_id, sm.quantity from public.stock_movements sm
              where sm.order_id = o.id and sm.movement_type = 'sale' and sm.cycle = o.stock_cycle
                and sm.variant_id is not null loop
      select c.unit_cost into v_cost from public.stock_movement_costs c
        join public.stock_movements s2 on s2.id = c.movement_id
       where s2.order_id = o.id and s2.variant_id = m.variant_id and s2.movement_type = 'sale' and s2.cycle = o.stock_cycle;
      perform public.apply_stock_movement(m.variant_id, 'sale_cancel', -m.quantity, 'إلغاء طلب ' || o.order_code,
                                          v_cost, o.id, null, null, null, null, o.stock_cycle);
    end loop;
    perform set_config('badr.order_write', '1', true);
    update public.orders set stock_state = 'none' where id = o.id;
    perform set_config('badr.order_write', '0', true);
  end if;
end $$;

create or replace function public.orders_d_stock()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.sync_order_stock(new.id);
  return null;
end $$;
drop trigger if exists orders_d_stock_trg on public.orders;
create trigger orders_d_stock_trg after update of status on public.orders
  for each row execute function public.orders_d_stock();

-- 4. Create a sale from the dashboard ------------------------------------------------
-- p_items: [{"variant_id": "...", "quantity": 2}]    (prices always come from the database)
-- p_new_customer: {"full_name","phone","phone2","governorate_name","area_name","address","maps_url","notes"}
create or replace function public.create_sale(
  p_customer_id  uuid,
  p_new_customer jsonb,
  p_items        jsonb,
  p_discount     numeric default 0,
  p_delivery_fee numeric default null,
  p_paid         numeric default 0,
  p_method       text default 'cash',
  p_status       text default 'confirmed',
  p_notes        text default null,
  p_address      text default null,
  p_idem         text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_existing public.orders%rowtype;
  c public.customers%rowtype;
  v_created boolean := false;
  v_sub numeric(12,2) := 0; v_disc numeric := coalesce(p_discount, 0); v_paid numeric := coalesce(p_paid, 0);
  v_total numeric(12,2); v_no bigint; v_code text; v_id uuid; v_user text;
  r record; v public.product_variants%rowtype; pr public.products%rowtype;
begin
  if not public.has_perm('sales.create') then raise exception 'badr:forbidden'; end if;
  if p_idem is not null then
    select * into v_existing from public.orders where idem_key = p_idem;
    if found then
      return jsonb_build_object('order_id', v_existing.id, 'order_code', v_existing.order_code,
                                'invoice_no', v_existing.invoice_no, 'duplicate', true);
    end if;
  end if;
  if p_status not in ('pending','confirmed','preparing','shipped','delivered') then raise exception 'badr:status_invalid'; end if;
  if p_method is not null and p_method not in ('cash','instapay','wallet','bank_transfer','card','cod','other') then
    raise exception 'badr:method_invalid';
  end if;
  if v_disc < 0 or v_paid < 0 or (p_delivery_fee is not null and p_delivery_fee < 0) then raise exception 'badr:amount_invalid'; end if;
  if v_paid > 0 and not public.has_perm('payments.record') then raise exception 'badr:forbidden'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'badr:items_invalid';
  end if;

  -- customer: an existing one, or register a new one (re-using an existing phone number instead of duplicating it)
  if p_customer_id is not null then
    select * into c from public.customers where id = p_customer_id and is_active;
    if not found then raise exception 'badr:customer_unknown'; end if;
  elsif p_new_customer is not null then
    select * into c from public.customers where phone = public.normalize_phone(p_new_customer ->> 'phone');
    if not found then
      insert into public.customers (full_name, phone, phone2, governorate_name, area_name, address, maps_url, notes, created_by)
      values (p_new_customer ->> 'full_name', p_new_customer ->> 'phone', p_new_customer ->> 'phone2',
              p_new_customer ->> 'governorate_name', p_new_customer ->> 'area_name', p_new_customer ->> 'address',
              p_new_customer ->> 'maps_url', p_new_customer ->> 'notes', auth.uid())
      returning * into c;
      v_created := true;
    end if;
  else
    raise exception 'badr:customer_unknown';
  end if;

  create temp table if not exists _sale_lines (variant_id uuid, qty numeric, price numeric, pname text, vlabel text, unit text, line numeric) on commit drop;
  truncate _sale_lines;
  begin
    for r in select (e ->> 'variant_id')::uuid as vid, sum((e ->> 'quantity')::numeric) as qty
               from jsonb_array_elements(p_items) e group by 1 loop
      select * into v from public.product_variants where id = r.vid and is_active;
      if not found then raise exception 'badr:item_unavailable'; end if;
      select * into pr from public.products where id = v.product_id and archived_at is null;
      if not found then raise exception 'badr:item_unavailable'; end if;
      if r.qty is null or r.qty < v.min_quantity or r.qty > 100000 or mod(r.qty - v.min_quantity, v.quantity_step) <> 0 then
        raise exception 'badr:quantity_invalid';
      end if;
      insert into _sale_lines values (v.id, r.qty, v.price, pr.name_ar, v.label_ar, v.unit_ar, round(v.price * r.qty, 2));
    end loop;
  exception when invalid_text_representation or numeric_value_out_of_range or null_value_not_allowed then
    raise exception 'badr:items_invalid';
  end;

  select sum(line) into v_sub from _sale_lines;
  if v_disc > v_sub then raise exception 'badr:amount_invalid'; end if;
  v_total := v_sub - v_disc + coalesce(p_delivery_fee, 0);
  if v_paid > v_total then raise exception 'badr:overpay'; end if;

  select coalesce(a.full_name, u.email) into v_user
    from public.admins a left join auth.users u on u.id = a.user_id where a.user_id = auth.uid();
  v_no := nextval('public.order_number_seq');
  v_code := 'BDR-' || v_no;
  insert into public.orders (order_no, order_code, customer_id, customer_name, phone, governorate_name, area_name, address, notes,
                             subtotal, discount_amount, discount_label, delivery_fee, total, status, source,
                             created_by, created_by_name, payment_method, idem_key)
  values (v_no, v_code, c.id, c.full_name, c.phone, coalesce(c.governorate_name, '—'), coalesce(c.area_name, '—'),
          coalesce(nullif(btrim(coalesce(p_address, '')), ''), c.address, '—'),
          nullif(btrim(coalesce(p_notes, '')), ''),
          v_sub, v_disc, case when v_disc > 0 then 'خصم' end, p_delivery_fee, v_total, 'pending', 'staff',
          auth.uid(), v_user, p_method, p_idem)
  returning id into v_id;

  insert into public.order_items (order_id, product_id, variant_id, product_name, variant_label, unit_ar, unit_price, quantity, line_total)
  select v_id, v2.product_id, l.variant_id, l.pname, l.vlabel, l.unit, l.price, l.qty, l.line
    from _sale_lines l join public.product_variants v2 on v2.id = l.variant_id;

  if p_status <> 'pending' then
    update public.orders set status = p_status where id = v_id;       -- deducts stock + issues the invoice number
  end if;
  if v_paid > 0 then
    perform public._add_customer_payment(c.id, v_id, 'payment', v_paid, coalesce(p_method, 'cash'), 'دفعة عند البيع',
                                         case when p_idem is null then null else p_idem || ':pay' end);
  end if;
  return (select jsonb_build_object('order_id', o.id, 'order_code', o.order_code, 'invoice_no', o.invoice_no,
                                    'customer_id', c.id, 'customer_created', v_created,
                                    'total', o.total, 'paid', o.paid_amount, 'remaining', o.total - o.paid_amount)
            from public.orders o where o.id = v_id);
end $$;

-- 5. Returns -----------------------------------------------------------------------------
create sequence if not exists public.return_no_seq start 1;
create table if not exists public.returns (
  id            uuid primary key default gen_random_uuid(),
  return_no     bigint not null unique default nextval('public.return_no_seq'),
  order_id      uuid not null references public.orders (id) on delete restrict,
  customer_id   uuid references public.customers (id) on delete restrict,
  reason        text not null,
  credit_amount numeric(12,2) not null check (credit_amount >= 0),
  refund_amount numeric(12,2) not null default 0 check (refund_amount >= 0),
  idem_key      text unique,
  user_id       uuid,
  user_name     text,
  created_at    timestamptz not null default now()
);
create index if not exists returns_order_idx on public.returns (order_id);
create table if not exists public.return_items (
  id            uuid primary key default gen_random_uuid(),
  return_id     uuid not null references public.returns (id) on delete cascade,
  order_item_id uuid not null references public.order_items (id) on delete restrict,
  variant_id    uuid references public.product_variants (id) on delete set null,
  product_name  text not null,
  variant_label text,
  quantity      numeric(10,2) not null check (quantity > 0),
  unit_price    numeric(10,2) not null,
  line_credit   numeric(12,2) not null,
  restocked     boolean not null default false
);
create index if not exists return_items_return_idx on public.return_items (return_id);
create index if not exists return_items_item_idx on public.return_items (order_item_id);

alter table public.stock_movements drop constraint if exists stock_movements_return_fk;
alter table public.stock_movements add constraint stock_movements_return_fk
  foreign key (return_id) references public.returns (id) on delete restrict;

-- p_items: [{"order_item_id": "...", "quantity": 1, "restock": true}]
create or replace function public.record_return(
  p_order uuid, p_items jsonb, p_reason text, p_refund numeric default 0,
  p_refund_method text default 'cash', p_idem text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype; v_id uuid; v_no bigint; v_user text;
  v_credit numeric(12,2) := 0; v_refund numeric := coalesce(p_refund, 0);
  e jsonb; oi public.order_items%rowtype; v_qty numeric; v_done numeric; v_line numeric(12,2);
  v_restock boolean; v_restocked boolean; v_cost numeric; v_ratio numeric;
begin
  if not public.has_perm('sales.cancel') then raise exception 'badr:forbidden'; end if;
  if p_idem is not null then
    select id, return_no into v_id, v_no from public.returns where idem_key = p_idem;
    if found then return jsonb_build_object('return_id', v_id, 'return_no', v_no, 'duplicate', true); end if;
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 2 then raise exception 'badr:reason_required'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'badr:items_invalid';
  end if;
  if v_refund < 0 or v_refund <> round(v_refund, 2) then raise exception 'badr:amount_invalid'; end if;
  if v_refund > 0 and (not public.has_perm('payments.record')
                       or p_refund_method not in ('cash','instapay','wallet','bank_transfer','card','other')) then
    raise exception 'badr:forbidden';
  end if;

  select * into o from public.orders where id = p_order for update;
  if not found or o.status not in ('confirmed','preparing','shipped','delivered') then raise exception 'badr:order_invalid'; end if;
  v_ratio := case when o.subtotal > 0 then 1 - o.discount_amount / o.subtotal else 1 end;

  select coalesce(a.full_name, u.email) into v_user
    from public.admins a left join auth.users u on u.id = a.user_id where a.user_id = auth.uid();
  insert into public.returns (order_id, customer_id, reason, credit_amount, refund_amount, idem_key, user_id, user_name)
  values (o.id, o.customer_id, btrim(p_reason), 0, 0, p_idem, auth.uid(), v_user)
  returning id, return_no into v_id, v_no;

  begin
    for e in select * from jsonb_array_elements(p_items) loop
      select * into oi from public.order_items where id = (e ->> 'order_item_id')::uuid and order_id = o.id;
      if not found then raise exception 'badr:items_invalid'; end if;
      v_qty := (e ->> 'quantity')::numeric;
      v_restock := coalesce((e ->> 'restock')::boolean, false);
      select coalesce(sum(quantity), 0) into v_done from public.return_items where order_item_id = oi.id;
      if v_qty is null or v_qty <= 0 or v_qty > oi.quantity - v_done then raise exception 'badr:return_quantity_invalid'; end if;
      v_line := round(oi.unit_price * v_qty * v_ratio, 2);
      v_credit := v_credit + v_line;
      v_restocked := false;
      if v_restock and oi.variant_id is not null and o.stock_state = 'deducted'
         and exists (select 1 from public.inventory i where i.variant_id = oi.variant_id and i.track_stock) then
        select unit_cost into v_cost from public.order_item_costs where order_item_id = oi.id;
        perform public.apply_stock_movement(oi.variant_id, 'return_in', v_qty, 'مرتجع رقم ' || v_no || ' - ' || o.order_code,
                                            v_cost, o.id, null, null, null, v_id, null);
        v_restocked := true;
      end if;
      insert into public.return_items (return_id, order_item_id, variant_id, product_name, variant_label, quantity, unit_price, line_credit, restocked)
      values (v_id, oi.id, oi.variant_id, oi.product_name, oi.variant_label, v_qty, oi.unit_price, v_line, v_restocked);
    end loop;
  exception when invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value then
    raise exception 'badr:items_invalid';
  end;

  if v_refund > o.paid_amount then raise exception 'badr:overpay'; end if;
  update public.returns set credit_amount = v_credit, refund_amount = v_refund where id = v_id;
  perform set_config('badr.order_write', '1', true);
  update public.orders set returned_amount = returned_amount + v_credit where id = o.id;
  perform set_config('badr.order_write', '0', true);
  if v_refund > 0 then
    perform public._add_customer_payment(o.customer_id, o.id, 'refund', v_refund, p_refund_method,
                                         'استرداد مرتجع رقم ' || v_no, case when p_idem is null then null else p_idem || ':refund' end);
  end if;
  return jsonb_build_object('return_id', v_id, 'return_no', v_no, 'credit', v_credit, 'refund', v_refund);
end $$;

-- 6. Customer account statement + balances --------------------------------------------
-- charge = the customer owes MORE (a sale, or money we gave back); payment = owes LESS (payment or returned goods).
-- balance = running amount the customer owes us (negative = we owe them). First line = balance before p_from.
create or replace function public.customer_statement(p_customer uuid, p_from date default null, p_to date default null)
returns table (entry_date timestamptz, entry_type text, ref text, description text, charge numeric, payment numeric, balance numeric, order_id uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_perm('customers.balances') then raise exception 'badr:forbidden'; end if;
  return query
  with rows as (
    select coalesce(o.billed_at, o.created_at) as ts, 'sale'::text as et, 'INV-' || o.invoice_no as rf,
           'طلب ' || o.order_code as ds, o.total as ch, 0::numeric as pa, 1 as ord, o.id as oid
      from public.orders o
     where o.customer_id = p_customer and o.status in ('confirmed','preparing','shipped','delivered')
    union all
    select r.created_at, 'return', 'RET-' || r.return_no, 'مرتجع - ' || r.reason, 0::numeric, r.credit_amount, 2, r.order_id
      from public.returns r where r.customer_id = p_customer and r.credit_amount > 0
    union all
    select cp.paid_at,
           case cp.kind when 'payment' then 'payment' else 'refund' end,
           'RCT-' || cp.receipt_no,
           case cp.kind when 'payment' then 'دفعة' else 'استرداد' end || ' (' || cp.method || ')' || coalesce(' - ' || cp.notes, ''),
           case cp.kind when 'refund' then cp.amount else 0::numeric end,
           case cp.kind when 'payment' then cp.amount else 0::numeric end, 3, cp.order_id
      from public.customer_payments cp where cp.customer_id = p_customer
  ),
  opening as (
    select coalesce(sum(r.ch - r.pa), 0) as b from rows r
     where p_from is not null and (r.ts at time zone 'Africa/Cairo')::date < p_from
  ),
  inrange as (
    select * from rows r
     where (p_from is null or (r.ts at time zone 'Africa/Cairo')::date >= p_from)
       and (p_to   is null or (r.ts at time zone 'Africa/Cairo')::date <= p_to)
  ),
  lines as (
    select null::timestamptz as ts, 'opening'::text as et, null::text as rf, 'رصيد سابق'::text as ds,
           0::numeric as ch, 0::numeric as pa, 0 as ord, null::uuid as oid, (select b from opening) as delta
     where p_from is not null
    union all
    select ts, et, rf, ds, ch, pa, ord, oid, ch - pa from inrange
  )
  select l.ts, l.et, l.rf, l.ds, l.ch, l.pa,
         sum(l.delta) over (order by l.ts nulls first, l.ord, l.rf rows between unbounded preceding and current row),
         l.oid
    from lines l
   order by l.ts nulls first, l.ord, l.rf;
end $$;

create or replace function public.customer_balances()
returns table (customer_id uuid, full_name text, phone text, orders_count bigint, purchases numeric, returns numeric, paid numeric, balance numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_perm('customers.balances') then raise exception 'badr:forbidden'; end if;
  return query
  select c.id, c.full_name, c.phone, x.cnt, x.purchases, x.returns, x.paid,
         x.purchases - x.returns - x.paid
    from public.customers c
    cross join lateral (
      select (select count(*) from public.orders o where o.customer_id = c.id and o.status in ('confirmed','preparing','shipped','delivered')) as cnt,
             coalesce((select sum(o.total) from public.orders o where o.customer_id = c.id and o.status in ('confirmed','preparing','shipped','delivered')), 0) as purchases,
             coalesce((select sum(r.credit_amount) from public.returns r where r.customer_id = c.id), 0) as returns,
             coalesce((select sum(case cp.kind when 'payment' then cp.amount else -cp.amount end) from public.customer_payments cp where cp.customer_id = c.id), 0) as paid
    ) x
   order by 8 desc, c.full_name;
end $$;

-- the old dashboard numbers keep working, now aware of the extra status
create or replace function public.admin_stats()
returns jsonb language plpgsql stable security invoker set search_path = public as $$
begin
  if not public.has_perm('dashboard.view') then raise exception 'badr:forbidden'; end if;
  return jsonb_build_object(
    'total_orders',     (select count(*) from public.orders),
    'pending_orders',   (select count(*) from public.orders where status = 'pending'),
    'total_sales',      (select coalesce(sum(total), 0) from public.orders where status in ('confirmed','preparing','shipped','delivered')),
    'products_count',   (select count(*) from public.products),
    'active_products',  (select count(*) from public.products where is_active),
    'zones_without_fee',(select count(*) from public.governorates where is_active and fee is null
                          and not exists (select 1 from public.delivery_areas a where a.governorate_id = governorates.id and a.is_active and a.fee is not null))
  );
end $$;

-- 7. Security rules ---------------------------------------------------------------------
alter table public.order_item_costs  enable row level security;
alter table public.customer_payments enable row level security;
alter table public.returns           enable row level security;
alter table public.return_items      enable row level security;
do $$
declare r record;
begin
  for r in select schemaname, tablename, policyname from pg_policies
            where schemaname = 'public' and tablename in ('order_item_costs','customer_payments','returns','return_items')
  loop execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename); end loop;
end $$;
create policy order_item_costs_read on public.order_item_costs for select to authenticated
  using (public.has_perm('inventory.cost') or public.has_perm('finance.view'));
create policy customer_payments_read on public.customer_payments for select to authenticated
  using (public.has_perm('customers.balances') or public.has_perm('payments.record') or public.has_perm('sales.view'));
create policy returns_read on public.returns for select to authenticated using (public.has_perm('sales.view'));
create policy return_items_read on public.return_items for select to authenticated using (public.has_perm('sales.view'));

do $$
begin
  drop trigger if exists audit_customer_payments on public.customer_payments;
  create trigger audit_customer_payments after insert on public.customer_payments
    for each row execute function public.audit_row();
  drop trigger if exists audit_returns on public.returns;
  create trigger audit_returns after insert on public.returns
    for each row execute function public.audit_row();
end $$;

revoke all on public.order_item_costs, public.customer_payments, public.returns, public.return_items from public, anon, authenticated;
grant select on public.order_item_costs, public.customer_payments, public.returns, public.return_items to authenticated;

revoke all on function public.customer_payments_immutable(), public.customer_payment_cache(), public.orders_a_guard(),
  public.orders_b_total(), public.orders_c_status(), public.orders_d_stock(), public.sync_order_stock(uuid),
  public._add_customer_payment(uuid, uuid, text, numeric, text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.record_customer_payment(uuid, uuid, numeric, text, text, text, timestamptz),
  public.create_sale(uuid, jsonb, jsonb, numeric, numeric, numeric, text, text, text, text, text),
  public.record_return(uuid, jsonb, text, numeric, text, text),
  public.customer_statement(uuid, date, date), public.customer_balances(), public.admin_stats()
  from public, anon, authenticated;
grant execute on function public.record_customer_payment(uuid, uuid, numeric, text, text, text, timestamptz),
  public.create_sale(uuid, jsonb, jsonb, numeric, numeric, numeric, text, text, text, text, text),
  public.record_return(uuid, jsonb, text, numeric, text, text),
  public.customer_statement(uuid, date, date), public.customer_balances(), public.admin_stats()
  to authenticated;
