-- =====================================================================
-- BADR ERP  |  Migration 30: customers (CRM), purchases, supplier payments, supplier statements
-- ADDITIVE and re-runnable. Needs migrations 10 and 20 and a backup from the last 24 hours.
-- Your existing orders are kept as they are; each one is now linked to a customer created from its phone number.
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

-- 1. Customers (CRM) --------------------------------------------------------
create or replace function public.normalize_phone(p text)
returns text language sql immutable as $$
  select nullif(
    regexp_replace(
      regexp_replace(translate(coalesce(p, ''), '٠١٢٣٤٥٦٧٨٩', '0123456789'), '[\s\-\.\(\)]', '', 'g'),
      '^(\+20|0020|20)', '0'),
    '')
$$;

create table if not exists public.customers (
  id              uuid primary key default gen_random_uuid(),
  full_name       text not null,
  phone           text not null,
  phone2          text,
  governorate_name text,
  area_name       text,
  address         text,
  maps_url        text,
  notes           text,
  is_active       boolean not null default true,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
-- One customer per phone number (archived customers keep their number, so they can be re-activated instead of duplicated).
create unique index if not exists customers_phone_key on public.customers (phone);
create index if not exists customers_name_idx on public.customers (lower(full_name));

create or replace function public.customers_clean()
returns trigger language plpgsql as $$
begin
  new.full_name := btrim(coalesce(new.full_name, ''));
  new.phone     := public.normalize_phone(new.phone);
  new.phone2    := public.normalize_phone(new.phone2);
  new.governorate_name := nullif(btrim(coalesce(new.governorate_name, '')), '');
  new.area_name := nullif(btrim(coalesce(new.area_name, '')), '');
  new.address   := nullif(btrim(coalesce(new.address, '')), '');
  new.maps_url  := nullif(btrim(coalesce(new.maps_url, '')), '');
  new.notes     := nullif(btrim(coalesce(new.notes, '')), '');
  if char_length(new.full_name) < 2 or char_length(new.full_name) > 100 then raise exception 'badr:name_invalid'; end if;
  if new.phone is null or new.phone !~ '^[0-9]{8,15}$' then raise exception 'badr:phone_invalid'; end if;
  if new.phone2 is not null and new.phone2 !~ '^[0-9]{8,15}$' then raise exception 'badr:phone_invalid'; end if;
  if new.address is not null and char_length(new.address) > 300 then raise exception 'badr:address_invalid'; end if;
  if new.maps_url is not null and (new.maps_url !~* '^https?://' or char_length(new.maps_url) > 500) then
    raise exception 'badr:url_invalid';
  end if;
  if new.notes is not null and char_length(new.notes) > 2000 then raise exception 'badr:notes_invalid'; end if;
  return new;
end $$;
drop trigger if exists customers_clean_trg on public.customers;
create trigger customers_clean_trg before insert or update on public.customers
  for each row execute function public.customers_clean();
drop trigger if exists customers_touch on public.customers;
create trigger customers_touch before update on public.customers
  for each row execute function public.touch_updated_at();

-- Orders know their customer. Web orders find-or-create the customer by phone automatically.
alter table public.orders add column if not exists customer_id uuid references public.customers (id) on delete restrict;
create index if not exists orders_customer_idx on public.orders (customer_id);

create or replace function public.orders_link_customer()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if new.customer_id is null then
    select id into v_id from public.customers where phone = public.normalize_phone(new.phone);
    if v_id is null then
      insert into public.customers (full_name, phone, governorate_name, area_name, address)
      values (new.customer_name, new.phone, new.governorate_name, new.area_name, new.address)
      on conflict (phone) do nothing;
      select id into v_id from public.customers where phone = public.normalize_phone(new.phone);
    end if;
    new.customer_id := v_id;
  end if;
  return new;
end $$;
drop trigger if exists orders_link_customer_trg on public.orders;
create trigger orders_link_customer_trg before insert on public.orders
  for each row execute function public.orders_link_customer();

-- Build the customer list from the orders that already exist (no order is changed except for the new link).
insert into public.customers (full_name, phone, governorate_name, area_name, address, created_at)
select distinct on (o.phone) o.customer_name, o.phone, o.governorate_name, o.area_name, o.address,
       (select min(x.created_at) from public.orders x where x.phone = o.phone)
  from public.orders o
 where public.normalize_phone(o.phone) is not null
 order by o.phone, o.created_at desc
on conflict (phone) do nothing;
update public.orders o set customer_id = c.id
  from public.customers c where c.phone = public.normalize_phone(o.phone) and o.customer_id is null;

-- 2. Purchases from suppliers -----------------------------------------------
create sequence if not exists public.purchase_no_seq start 1;
create table if not exists public.purchases (
  id                  uuid primary key default gen_random_uuid(),
  purchase_no         bigint not null unique default nextval('public.purchase_no_seq'),
  supplier_id         uuid not null references public.suppliers (id) on delete restrict,
  purchase_date       date not null default (now() at time zone 'Africa/Cairo')::date,
  supplier_invoice_no text,
  subtotal            numeric(12,2) not null check (subtotal >= 0),
  discount            numeric(12,2) not null default 0 check (discount >= 0),
  extra_costs         numeric(12,2) not null default 0 check (extra_costs >= 0),
  total               numeric(12,2) not null check (total >= 0),
  paid_amount         numeric(12,2) not null default 0 check (paid_amount >= 0),
  status              text not null default 'received' check (status in ('received','cancelled')),
  notes               text,
  idem_key            text unique,
  created_by          uuid,
  created_by_name     text,
  created_at          timestamptz not null default now(),
  cancelled_at        timestamptz,
  cancel_reason       text
);
create index if not exists purchases_supplier_idx on public.purchases (supplier_id, created_at desc);

create table if not exists public.purchase_items (
  id           uuid primary key default gen_random_uuid(),
  purchase_id  uuid not null references public.purchases (id) on delete cascade,
  variant_id   uuid references public.product_variants (id) on delete set null,
  variant_name text not null,
  quantity     numeric(14,3) not null check (quantity > 0),
  unit_cost    numeric(12,4) not null check (unit_cost >= 0),
  line_total   numeric(12,2) not null
);
create index if not exists purchase_items_purchase_idx on public.purchase_items (purchase_id);

create table if not exists public.supplier_payments (
  id          uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id) on delete restrict,
  purchase_id uuid references public.purchases (id) on delete restrict,
  amount      numeric(12,2) not null check (amount > 0),
  method      text not null default 'cash' check (method in ('cash','instapay','wallet','bank_transfer','card','other')),
  paid_at     timestamptz not null default now(),
  notes       text,
  idem_key    text unique,
  user_id     uuid,
  user_name   text,
  created_at  timestamptz not null default now()
);
create index if not exists supplier_payments_supplier_idx on public.supplier_payments (supplier_id, paid_at desc);
create index if not exists supplier_payments_purchase_idx on public.supplier_payments (purchase_id);

create or replace function public.supplier_payments_immutable()
returns trigger language plpgsql as $$
begin raise exception 'badr:payment_immutable'; end $$;
drop trigger if exists supplier_payments_no_change on public.supplier_payments;
create trigger supplier_payments_no_change before update or delete on public.supplier_payments
  for each row when (pg_trigger_depth() = 0) execute function public.supplier_payments_immutable();

create or replace function public.supplier_payment_cache()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.purchase_id is not null then
    update public.purchases set paid_amount =
      (select coalesce(sum(amount), 0) from public.supplier_payments where purchase_id = new.purchase_id)
     where id = new.purchase_id;
  end if;
  return new;
end $$;
drop trigger if exists supplier_payments_cache_trg on public.supplier_payments;
create trigger supplier_payments_cache_trg after insert on public.supplier_payments
  for each row execute function public.supplier_payment_cache();

create or replace function public.record_supplier_payment(
  p_supplier uuid, p_purchase uuid, p_amount numeric, p_method text default 'cash',
  p_notes text default null, p_idem text default null, p_paid_at timestamptz default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_user text; pu public.purchases%rowtype;
begin
  if not public.has_perm('purchases.create') then raise exception 'badr:forbidden'; end if;
  if p_idem is not null then
    select id into v_id from public.supplier_payments where idem_key = p_idem;
    if found then return v_id; end if;
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then raise exception 'badr:amount_invalid'; end if;
  if p_method not in ('cash','instapay','wallet','bank_transfer','card','other') then raise exception 'badr:method_invalid'; end if;
  if not exists (select 1 from public.suppliers where id = p_supplier) then raise exception 'badr:supplier_unknown'; end if;
  if p_purchase is not null then
    select * into pu from public.purchases where id = p_purchase for update;
    if not found or pu.supplier_id <> p_supplier or pu.status <> 'received' then raise exception 'badr:purchase_invalid'; end if;
    if p_amount > pu.total - pu.paid_amount then raise exception 'badr:overpay'; end if;
  end if;
  select coalesce(a.full_name, u.email) into v_user
    from public.admins a left join auth.users u on u.id = a.user_id where a.user_id = auth.uid();
  insert into public.supplier_payments (supplier_id, purchase_id, amount, method, paid_at, notes, idem_key, user_id, user_name)
  values (p_supplier, p_purchase, p_amount, p_method, coalesce(p_paid_at, now()),
          nullif(btrim(coalesce(p_notes, '')), ''), p_idem, auth.uid(), v_user)
  returning id into v_id;
  return v_id;
end $$;

-- p_items: [{"variant_id": "...", "quantity": 12, "unit_cost": 250}, ...]
-- Delivery/extra costs and discounts are spread over the lines, so the stock's average cost is the TRUE landed cost.
create or replace function public.record_purchase(
  p_supplier   uuid,
  p_items      jsonb,
  p_discount   numeric default 0,
  p_extra      numeric default 0,
  p_paid       numeric default 0,
  p_method     text default 'cash',
  p_invoice_no text default null,
  p_date       date default null,
  p_notes      text default null,
  p_idem       text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_no bigint; v_sub numeric(12,2) := 0; v_total numeric(12,2);
  v_disc numeric := coalesce(p_discount, 0); v_extra numeric := coalesce(p_extra, 0); v_paid numeric := coalesce(p_paid, 0);
  v_user text; v_factor numeric; l record; v_name text; v_eff numeric;
begin
  if not public.has_perm('purchases.create') then raise exception 'badr:forbidden'; end if;
  if p_idem is not null then
    select id, purchase_no into v_id, v_no from public.purchases where idem_key = p_idem;
    if found then return jsonb_build_object('purchase_id', v_id, 'purchase_no', v_no, 'duplicate', true); end if;
  end if;
  if not exists (select 1 from public.suppliers where id = p_supplier and is_active) then raise exception 'badr:supplier_unknown'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'badr:items_invalid';
  end if;
  if v_disc < 0 or v_extra < 0 or v_paid < 0 then raise exception 'badr:amount_invalid'; end if;
  if p_method not in ('cash','instapay','wallet','bank_transfer','card','other') then raise exception 'badr:method_invalid'; end if;

  create temp table if not exists _pur_lines (n int, variant_id uuid, qty numeric, cost numeric, line numeric) on commit drop;
  truncate _pur_lines;
  begin
    insert into _pur_lines (n, variant_id, qty, cost, line)
    select ord, (e ->> 'variant_id')::uuid, (e ->> 'quantity')::numeric, (e ->> 'unit_cost')::numeric,
           round((e ->> 'quantity')::numeric * (e ->> 'unit_cost')::numeric, 2)
      from jsonb_array_elements(p_items) with ordinality as t(e, ord);
  exception when invalid_text_representation or numeric_value_out_of_range or null_value_not_allowed then
    raise exception 'badr:items_invalid';
  end;
  if exists (select 1 from _pur_lines where qty is null or qty <= 0 or cost is null or cost < 0 or variant_id is null)
     or exists (select 1 from _pur_lines pl left join public.product_variants v on v.id = pl.variant_id where v.id is null) then
    raise exception 'badr:items_invalid';
  end if;

  select sum(line) into v_sub from _pur_lines;
  if v_disc > v_sub then raise exception 'badr:amount_invalid'; end if;
  v_total := v_sub - v_disc + v_extra;
  if v_paid > v_total then raise exception 'badr:overpay'; end if;

  select coalesce(a.full_name, u.email) into v_user
    from public.admins a left join auth.users u on u.id = a.user_id where a.user_id = auth.uid();
  insert into public.purchases (supplier_id, purchase_date, supplier_invoice_no, subtotal, discount, extra_costs, total,
                                notes, idem_key, created_by, created_by_name)
  values (p_supplier, coalesce(p_date, (now() at time zone 'Africa/Cairo')::date), nullif(btrim(coalesce(p_invoice_no, '')), ''),
          v_sub, v_disc, v_extra, v_total, nullif(btrim(coalesce(p_notes, '')), ''), p_idem, auth.uid(), v_user)
  returning id, purchase_no into v_id, v_no;

  v_factor := case when v_sub > 0 then 1 + (v_extra - v_disc) / v_sub else 1 end;
  for l in select * from _pur_lines order by n loop
    select p.name_ar || coalesce(' - ' || v.label_ar, '') into v_name
      from public.product_variants v join public.products p on p.id = v.product_id where v.id = l.variant_id;
    insert into public.purchase_items (purchase_id, variant_id, variant_name, quantity, unit_cost, line_total)
    values (v_id, l.variant_id, v_name, l.qty, l.cost, l.line);
    v_eff := round(l.cost * v_factor, 4);
    perform public.apply_stock_movement(l.variant_id, 'purchase', l.qty, 'مشتريات رقم ' || v_no, v_eff, null, v_id);
  end loop;

  if v_paid > 0 then
    perform public.record_supplier_payment(p_supplier, v_id, v_paid, p_method, 'دفعة عند الشراء',
                                           case when p_idem is null then null else p_idem || ':pay' end);
  end if;
  return jsonb_build_object('purchase_id', v_id, 'purchase_no', v_no, 'total', v_total, 'paid', v_paid);
end $$;

create or replace function public.cancel_purchase(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare pu public.purchases%rowtype; it record;
begin
  if not public.has_perm('suppliers.edit') then raise exception 'badr:forbidden'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 2 then raise exception 'badr:reason_required'; end if;
  select * into pu from public.purchases where id = p_id for update;
  if not found or pu.status <> 'received' then raise exception 'badr:purchase_invalid'; end if;
  for it in select * from public.purchase_items where purchase_id = p_id and variant_id is not null loop
    perform public.apply_stock_movement(it.variant_id, 'purchase_cancel', -it.quantity,
                                        'إلغاء مشتريات رقم ' || pu.purchase_no, null, null, p_id);
  end loop;
  update public.purchases set status = 'cancelled', cancelled_at = now(), cancel_reason = btrim(p_reason) where id = p_id;
end $$;

-- 3. Supplier account statement ------------------------------------------------
-- charge  = what we owe the supplier went UP (purchase);  payment = it went DOWN (payment or cancelled purchase)
-- balance = running amount we owe (positive) -- first line is the opening balance before p_from.
create or replace function public.supplier_statement(p_supplier uuid, p_from date default null, p_to date default null)
returns table (entry_date timestamptz, entry_type text, ref text, description text, charge numeric, payment numeric, balance numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_perm('suppliers.balances') then raise exception 'badr:forbidden'; end if;
  return query
  with rows as (
    select p.created_at as ts, 'purchase'::text as et, 'PUR-' || p.purchase_no as rf,
           coalesce('فاتورة المورد ' || p.supplier_invoice_no, 'مشتريات') as ds,
           p.total as ch, 0::numeric as pa, 1 as ord
      from public.purchases p where p.supplier_id = p_supplier
    union all
    select p.cancelled_at, 'cancel', 'PUR-' || p.purchase_no, 'إلغاء مشتريات: ' || coalesce(p.cancel_reason, ''), 0::numeric, p.total, 2
      from public.purchases p where p.supplier_id = p_supplier and p.status = 'cancelled'
    union all
    select sp.paid_at, 'payment', 'PAY-' || left(sp.id::text, 8),
           'دفعة (' || sp.method || ')' || coalesce(' - ' || sp.notes, ''), 0::numeric, sp.amount, 3
      from public.supplier_payments sp where sp.supplier_id = p_supplier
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
           0::numeric as ch, 0::numeric as pa, 0 as ord, (select b from opening) as delta
     where p_from is not null
    union all
    select ts, et, rf, ds, ch, pa, ord, ch - pa from inrange
  )
  select l.ts, l.et, l.rf, l.ds, l.ch, l.pa,
         sum(l.delta) over (order by l.ts nulls first, l.ord, l.rf rows between unbounded preceding and current row)
    from lines l
   order by l.ts nulls first, l.ord, l.rf;
end $$;

create or replace function public.supplier_balances()
returns table (supplier_id uuid, name text, purchased numeric, paid numeric, balance numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_perm('suppliers.balances') then raise exception 'badr:forbidden'; end if;
  return query
  select s.id, s.name, x.purchased, x.paid, x.purchased - x.paid
    from public.suppliers s
    cross join lateral (
      select coalesce((select sum(p.total) from public.purchases p where p.supplier_id = s.id and p.status = 'received'), 0) as purchased,
             coalesce((select sum(sp.amount) from public.supplier_payments sp where sp.supplier_id = s.id), 0) as paid
    ) x
   order by 5 desc, s.name;
end $$;

-- 4. Security rules -----------------------------------------------------------
alter table public.customers         enable row level security;
alter table public.purchases         enable row level security;
alter table public.purchase_items    enable row level security;
alter table public.supplier_payments enable row level security;

do $$
declare r record;
begin
  for r in select schemaname, tablename, policyname from pg_policies
            where schemaname = 'public' and tablename in ('customers','purchases','purchase_items','supplier_payments')
  loop execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename); end loop;
end $$;

create policy customers_read on public.customers for select to authenticated
  using (public.has_perm('customers.view') or public.has_perm('sales.create') or public.has_perm('customers.balances'));
create policy customers_ins on public.customers for insert to authenticated
  with check (public.has_perm('customers.edit'));
create policy customers_upd on public.customers for update to authenticated
  using (public.has_perm('customers.edit')) with check (public.has_perm('customers.edit'));
-- (customers are archived, never deleted: no delete rule)

create policy purchases_read on public.purchases for select to authenticated
  using (public.has_perm('suppliers.view') or public.has_perm('purchases.create'));
create policy purchase_items_read on public.purchase_items for select to authenticated
  using (public.has_perm('suppliers.view') or public.has_perm('purchases.create'));
create policy supplier_payments_read on public.supplier_payments for select to authenticated
  using (public.has_perm('suppliers.view') or public.has_perm('suppliers.balances'));

do $$
begin
  drop trigger if exists audit_customers on public.customers;
  create trigger audit_customers after insert or update or delete on public.customers
    for each row execute function public.audit_row();
  drop trigger if exists audit_purchases on public.purchases;
  create trigger audit_purchases after insert or update on public.purchases
    for each row execute function public.audit_row();
  drop trigger if exists audit_supplier_payments on public.supplier_payments;
  create trigger audit_supplier_payments after insert on public.supplier_payments
    for each row execute function public.audit_row();
end $$;

revoke all on public.customers, public.purchases, public.purchase_items, public.supplier_payments from public, anon, authenticated;
grant select on public.customers, public.purchases, public.purchase_items, public.supplier_payments to authenticated;
grant insert, update on public.customers to authenticated;

revoke all on function public.normalize_phone(text), public.customers_clean(), public.orders_link_customer(),
  public.supplier_payments_immutable(), public.supplier_payment_cache() from public, anon, authenticated;
grant execute on function public.normalize_phone(text) to authenticated;
revoke all on function public.record_supplier_payment(uuid, uuid, numeric, text, text, text, timestamptz),
  public.record_purchase(uuid, jsonb, numeric, numeric, numeric, text, text, date, text, text),
  public.cancel_purchase(uuid, text), public.supplier_statement(uuid, date, date), public.supplier_balances()
  from public, anon, authenticated;
grant execute on function public.record_supplier_payment(uuid, uuid, numeric, text, text, text, timestamptz),
  public.record_purchase(uuid, jsonb, numeric, numeric, numeric, text, text, date, text, text),
  public.cancel_purchase(uuid, text), public.supplier_statement(uuid, date, date), public.supplier_balances()
  to authenticated;
