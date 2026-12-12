-- =====================================================================
-- BADR ERP  |  Migration 20: inventory, stock movements, filling, stocktake, suppliers
-- ADDITIVE and re-runnable. Needs migration 10 first and a backup from the last 24 hours.
-- Stock tracking is OFF for every product until you enter its opening stock, so the
-- shop keeps taking orders exactly as before.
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

-- 1. Suppliers --------------------------------------------------------------
create table if not exists public.suppliers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 2 and 120),
  phone      text,
  address    text,
  notes      text,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists suppliers_touch on public.suppliers;
create trigger suppliers_touch before update on public.suppliers
  for each row execute function public.touch_updated_at();

-- Archive flag for products (archived products are also switched off in the shop by the app).
alter table public.products add column if not exists archived_at timestamptz;

-- 2. Inventory: one private row per sellable size (variant) -------------------
-- Kept OUT of product_variants on purpose: that table is public (the shop reads it),
-- and stock levels / SKUs must not be.
create table if not exists public.inventory (
  variant_id  uuid primary key references public.product_variants (id) on delete cascade,
  sku         text,
  stock_unit  text,
  stock_qty   numeric(14,3) not null default 0 check (stock_qty >= 0),
  min_stock   numeric(14,3) not null default 0 check (min_stock >= 0),
  track_stock boolean not null default false,
  supplier_id uuid references public.suppliers (id) on delete set null,
  updated_at  timestamptz not null default now()
);
create unique index if not exists inventory_sku_key on public.inventory (lower(sku)) where sku is not null and sku <> '';
create index if not exists inventory_supplier_idx on public.inventory (supplier_id);
drop trigger if exists inventory_touch on public.inventory;
create trigger inventory_touch before update on public.inventory
  for each row execute function public.touch_updated_at();

-- Purchase price (average cost). Private: only people with "inventory.cost" can see it.
create table if not exists public.inventory_costs (
  variant_id uuid primary key references public.inventory (variant_id) on delete cascade,
  cost_price numeric(12,4) check (cost_price is null or cost_price >= 0),
  updated_at timestamptz not null default now()
);
drop trigger if exists inventory_costs_touch on public.inventory_costs;
create trigger inventory_costs_touch before update on public.inventory_costs
  for each row execute function public.touch_updated_at();

-- Every size automatically gets an inventory row (existing sizes are filled in now).
create or replace function public.inventory_autocreate()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.inventory (variant_id) values (new.id) on conflict do nothing;
  return new;
end $$;
drop trigger if exists variants_inventory_row on public.product_variants;
create trigger variants_inventory_row after insert on public.product_variants
  for each row execute function public.inventory_autocreate();
insert into public.inventory (variant_id) select id from public.product_variants on conflict do nothing;

-- Stock numbers may ONLY change through the stock functions below (never by a direct UPDATE).
create or replace function public.inventory_guard()
returns trigger language plpgsql as $$
begin
  if (tg_op = 'UPDATE' and new.stock_qty is distinct from old.stock_qty)
     or (tg_op = 'INSERT' and new.stock_qty <> 0) then
    if coalesce(current_setting('badr.stock_write', true), '0') <> '1' then
      raise exception 'badr:stock_direct';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists inventory_guard_trg on public.inventory;
create trigger inventory_guard_trg before insert or update on public.inventory
  for each row execute function public.inventory_guard();

-- 3. Stock movements (append-only history) ---------------------------------
create table if not exists public.stock_movements (
  id            uuid primary key default gen_random_uuid(),
  seq           bigint generated always as identity,
  variant_id    uuid references public.product_variants (id) on delete set null,
  variant_name  text not null,
  movement_type text not null check (movement_type in
                  ('opening','purchase','purchase_cancel','sale','sale_cancel','return_in',
                   'adjust_in','adjust_out','damage','stocktake','fill_out','fill_in')),
  quantity      numeric(14,3) not null check (quantity <> 0),   -- + in, - out
  balance_after numeric(14,3) not null,
  reason        text,
  order_id      uuid references public.orders (id) on delete restrict,
  purchase_id   uuid,
  filling_id    uuid,
  stocktake_id  uuid,
  return_id     uuid,
  cycle         int,
  user_id       uuid,
  user_name     text,
  created_at    timestamptz not null default now()
);
create index if not exists stock_movements_variant_idx on public.stock_movements (variant_id, created_at desc);
create index if not exists stock_movements_created_idx on public.stock_movements (created_at desc);
create index if not exists stock_movements_order_idx   on public.stock_movements (order_id);
-- A given order can be deducted / restored only once per cycle, per size: no double deduction.
create unique index if not exists stock_movements_order_once
  on public.stock_movements (order_id, variant_id, movement_type, cycle)
  where order_id is not null and movement_type in ('sale','sale_cancel');

create table if not exists public.stock_movement_costs (
  movement_id uuid primary key references public.stock_movements (id) on delete cascade,
  unit_cost   numeric(12,4)
);

create or replace function public.stock_movements_immutable()
returns trigger language plpgsql as $$
begin
  -- The only allowed change: the database detaching a deleted size (variant_id -> null).
  if tg_op = 'UPDATE' and new.variant_id is null and old.variant_id is not null
     and (to_jsonb(new) - 'variant_id') = (to_jsonb(old) - 'variant_id') then
    return new;
  end if;
  raise exception 'badr:stock_history_immutable';
end $$;
drop trigger if exists stock_movements_no_change on public.stock_movements;
create trigger stock_movements_no_change before update on public.stock_movements
  for each row execute function public.stock_movements_immutable();
drop trigger if exists stock_movements_no_delete on public.stock_movements;
create trigger stock_movements_no_delete before delete on public.stock_movements
  for each row when (pg_trigger_depth() = 0) execute function public.stock_movements_immutable();

-- 4. The one internal routine that changes stock (never callable from the website)
create or replace function public.apply_stock_movement(
  p_variant    uuid,
  p_type       text,
  p_qty        numeric,
  p_reason     text,
  p_unit_cost  numeric default null,
  p_order      uuid default null,
  p_purchase   uuid default null,
  p_filling    uuid default null,
  p_stocktake  uuid default null,
  p_return     uuid default null,
  p_cycle      int  default null
) returns numeric language plpgsql security definer set search_path = public as $$
declare
  inv     public.inventory%rowtype;
  v_cost  numeric;
  v_name  text;
  v_new   numeric;
  v_mcost numeric;
  v_mid   uuid;
  v_user  text;
begin
  if p_qty is null or p_qty = 0 then raise exception 'badr:quantity_invalid'; end if;

  select p.name_ar || coalesce(' - ' || v.label_ar, '') into v_name
    from public.product_variants v join public.products p on p.id = v.product_id where v.id = p_variant;
  select * into inv from public.inventory where variant_id = p_variant for update;
  if inv.variant_id is null then raise exception 'badr:variant_unknown'; end if;

  if inv.stock_qty + p_qty < 0 then
    raise exception 'badr:insufficient_stock' using detail = v_name;
  end if;

  select cost_price into v_cost from public.inventory_costs where variant_id = p_variant;

  if p_qty > 0 and p_unit_cost is not null then
    v_mcost := p_unit_cost;
    insert into public.inventory_costs (variant_id, cost_price)
    values (p_variant, p_unit_cost)
    on conflict (variant_id) do update set cost_price =
      case when public.inventory_costs.cost_price is null or inv.stock_qty <= 0 then excluded.cost_price
           else round((inv.stock_qty * public.inventory_costs.cost_price + p_qty * p_unit_cost) / (inv.stock_qty + p_qty), 4) end;
  elsif p_qty < 0 then
    v_mcost := v_cost;                      -- what the goods that left had cost us
  else
    v_mcost := v_cost;
  end if;

  perform set_config('badr.stock_write', '1', true);
  update public.inventory set stock_qty = stock_qty + p_qty, track_stock = true where variant_id = p_variant
    returning stock_qty into v_new;
  perform set_config('badr.stock_write', '0', true);

  select coalesce(a.full_name, u.email) into v_user
    from public.admins a left join auth.users u on u.id = a.user_id where a.user_id = auth.uid();

  insert into public.stock_movements (variant_id, variant_name, movement_type, quantity, balance_after, reason,
                                      order_id, purchase_id, filling_id, stocktake_id, return_id, cycle, user_id, user_name)
  values (p_variant, v_name, p_type, p_qty, v_new, p_reason,
          p_order, p_purchase, p_filling, p_stocktake, p_return, p_cycle, auth.uid(), v_user)
  returning id into v_mid;
  if v_mcost is not null then
    insert into public.stock_movement_costs (movement_id, unit_cost) values (v_mid, v_mcost);
  end if;
  return v_new;
end $$;

-- 5. Manual stock in / out ---------------------------------------------------
create or replace function public.stock_move(
  p_variant   uuid,
  p_type      text,          -- opening | adjust_in | adjust_out | damage
  p_qty       numeric,       -- always positive; the type decides in / out
  p_reason    text,
  p_unit_cost numeric default null
) returns numeric language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('inventory.adjust') then raise exception 'badr:forbidden'; end if;
  if p_type not in ('opening','adjust_in','adjust_out','damage') then raise exception 'badr:type_invalid'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'badr:quantity_invalid'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 2 then raise exception 'badr:reason_required'; end if;
  if p_unit_cost is not null then
    if not public.has_perm('inventory.cost') then raise exception 'badr:forbidden'; end if;
    if p_unit_cost < 0 or p_type not in ('opening','adjust_in') then raise exception 'badr:cost_invalid'; end if;
  end if;
  return public.apply_stock_movement(
    p_variant, p_type, case when p_type in ('opening','adjust_in') then p_qty else -p_qty end,
    btrim(p_reason), p_unit_cost);
end $$;

-- 6. Filling (loose oil -> bottles) --------------------------------------------
create sequence if not exists public.filling_no_seq start 1;
create table if not exists public.fillings (
  id                uuid primary key default gen_random_uuid(),
  filling_no        bigint not null unique default nextval('public.filling_no_seq'),
  source_variant_id uuid references public.product_variants (id) on delete set null,
  source_name       text not null,
  source_qty        numeric(14,3) not null check (source_qty > 0),
  notes             text,
  idem_key          text unique,
  user_id           uuid,
  user_name         text,
  created_at        timestamptz not null default now()
);
create table if not exists public.filling_items (
  id           uuid primary key default gen_random_uuid(),
  filling_id   uuid not null references public.fillings (id) on delete cascade,
  variant_id   uuid references public.product_variants (id) on delete set null,
  variant_name text not null,
  quantity     numeric(14,3) not null check (quantity > 0)
);
create index if not exists filling_items_filling_idx on public.filling_items (filling_id);
create table if not exists public.filling_costs (
  filling_id       uuid primary key references public.fillings (id) on delete cascade,
  source_unit_cost numeric(12,4),
  extra_cost       numeric(12,2) not null default 0,
  total_cost       numeric(14,4)
);

-- p_outputs: [{"variant_id": "...", "quantity": 12}, ...]
-- The cost of the loose oil used (plus an optional extra cost, e.g. bottles and caps) is spread over
-- the new bottles in proportion to their selling prices. Any loss is therefore included in the cost.
create or replace function public.record_filling(
  p_source     uuid,
  p_source_qty numeric,
  p_outputs    jsonb,
  p_extra_cost numeric default 0,
  p_notes      text default null,
  p_idem       text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_id       uuid;
  v_no       bigint;
  v_src_name text;
  v_src_cost numeric;
  v_total    numeric;
  v_pricesum numeric := 0;
  v_user     text;
  v_extra    numeric := coalesce(p_extra_cost, 0);
  o          record;
  v_uc       numeric;
  v_out      jsonb := '[]'::jsonb;
begin
  if not public.has_perm('inventory.adjust') then raise exception 'badr:forbidden'; end if;

  if p_idem is not null then
    select id, filling_no into v_id, v_no from public.fillings where idem_key = p_idem;
    if found then return jsonb_build_object('filling_id', v_id, 'filling_no', v_no, 'duplicate', true); end if;
  end if;

  if p_source_qty is null or p_source_qty <= 0 then raise exception 'badr:quantity_invalid'; end if;
  if v_extra < 0 then raise exception 'badr:cost_invalid'; end if;
  if v_extra > 0 and not public.has_perm('inventory.cost') then raise exception 'badr:forbidden'; end if;
  if p_outputs is null or jsonb_typeof(p_outputs) <> 'array' or jsonb_array_length(p_outputs) not between 1 and 10 then
    raise exception 'badr:items_invalid';
  end if;

  create temp table if not exists _fill_out (variant_id uuid, qty numeric, price numeric) on commit drop;
  truncate _fill_out;
  begin
    insert into _fill_out (variant_id, qty, price)
    select (e ->> 'variant_id')::uuid, sum((e ->> 'quantity')::numeric), max(v.price)
      from jsonb_array_elements(p_outputs) e
      join public.product_variants v on v.id = (e ->> 'variant_id')::uuid
     group by 1;
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'badr:items_invalid';
  end;
  if (select count(*) from _fill_out) <> (select count(distinct e ->> 'variant_id') from jsonb_array_elements(p_outputs) e)
     or exists (select 1 from _fill_out where qty <= 0 or variant_id = p_source) then
    raise exception 'badr:items_invalid';
  end if;

  select p.name_ar || coalesce(' - ' || v.label_ar, '') into v_src_name
    from public.product_variants v join public.products p on p.id = v.product_id where v.id = p_source;
  if v_src_name is null then raise exception 'badr:variant_unknown'; end if;

  select cost_price into v_src_cost from public.inventory_costs where variant_id = p_source;
  v_total := case when v_src_cost is null then null else round(v_src_cost * p_source_qty + v_extra, 4) end;
  select coalesce(sum(qty * price), 0) into v_pricesum from _fill_out;

  select coalesce(a.full_name, u.email) into v_user
    from public.admins a left join auth.users u on u.id = a.user_id where a.user_id = auth.uid();

  insert into public.fillings (source_variant_id, source_name, source_qty, notes, idem_key, user_id, user_name)
  values (p_source, v_src_name, p_source_qty, nullif(btrim(coalesce(p_notes, '')), ''), p_idem, auth.uid(), v_user)
  returning id, filling_no into v_id, v_no;
  insert into public.filling_costs (filling_id, source_unit_cost, extra_cost, total_cost)
  values (v_id, v_src_cost, v_extra, v_total);

  -- loose oil goes out ...
  perform public.apply_stock_movement(p_source, 'fill_out', -p_source_qty, 'تعبئة رقم ' || v_no, null, null, null, v_id);
  -- ... bottles come in
  for o in select f.variant_id, f.qty, f.price, p.name_ar || coalesce(' - ' || v.label_ar, '') as nm
             from _fill_out f join public.product_variants v on v.id = f.variant_id
             join public.products p on p.id = v.product_id loop
    v_uc := case when v_total is null or v_pricesum = 0 then null
                 else round(v_total * o.price / v_pricesum, 4) end;
    perform public.apply_stock_movement(o.variant_id, 'fill_in', o.qty, 'تعبئة رقم ' || v_no, v_uc, null, null, v_id);
    insert into public.filling_items (filling_id, variant_id, variant_name, quantity) values (v_id, o.variant_id, o.nm, o.qty);
    v_out := v_out || jsonb_build_object('variant_id', o.variant_id, 'quantity', o.qty);
  end loop;

  return jsonb_build_object('filling_id', v_id, 'filling_no', v_no, 'outputs', v_out);
end $$;

-- 7. Stocktake (physical count) -------------------------------------------------
create sequence if not exists public.stocktake_no_seq start 1;
create table if not exists public.stocktakes (
  id                uuid primary key default gen_random_uuid(),
  stocktake_no      bigint not null unique default nextval('public.stocktake_no_seq'),
  status            text not null default 'draft' check (status in ('draft','completed','cancelled')),
  notes             text,
  created_by        uuid,
  created_by_name   text,
  created_at        timestamptz not null default now(),
  completed_at      timestamptz,
  completed_by_name text
);
create table if not exists public.stocktake_items (
  id           uuid primary key default gen_random_uuid(),
  stocktake_id uuid not null references public.stocktakes (id) on delete cascade,
  variant_id   uuid references public.product_variants (id) on delete set null,
  variant_name text not null,
  unit         text,
  system_qty   numeric(14,3) not null,                      -- recorded stock when the count started
  counted_qty  numeric(14,3) check (counted_qty is null or counted_qty >= 0),
  difference   numeric(14,3) generated always as (counted_qty - system_qty) stored,
  applied      boolean not null default false,
  unique (stocktake_id, variant_id)
);
create index if not exists stocktake_items_st_idx on public.stocktake_items (stocktake_id);

create or replace function public.stocktake_start(p_notes text default null, p_variant_ids uuid[] default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_user text;
begin
  if not public.has_perm('inventory.adjust') then raise exception 'badr:forbidden'; end if;
  if exists (select 1 from public.stocktakes where status = 'draft') then raise exception 'badr:stocktake_open'; end if;
  select coalesce(a.full_name, u.email) into v_user
    from public.admins a left join auth.users u on u.id = a.user_id where a.user_id = auth.uid();
  insert into public.stocktakes (notes, created_by, created_by_name)
  values (nullif(btrim(coalesce(p_notes, '')), ''), auth.uid(), v_user) returning id into v_id;
  insert into public.stocktake_items (stocktake_id, variant_id, variant_name, unit, system_qty)
  select v_id, i.variant_id, p.name_ar || coalesce(' - ' || v.label_ar, ''),
         coalesce(i.stock_unit, v.unit_ar), i.stock_qty
    from public.inventory i
    join public.product_variants v on v.id = i.variant_id
    join public.products p on p.id = v.product_id
   where i.track_stock and (p_variant_ids is null or i.variant_id = any (p_variant_ids));
  if not exists (select 1 from public.stocktake_items where stocktake_id = v_id) then
    raise exception 'badr:stocktake_empty';
  end if;
  return v_id;
end $$;

create or replace function public.stocktake_count(p_stocktake uuid, p_variant uuid, p_counted numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('inventory.adjust') then raise exception 'badr:forbidden'; end if;
  if p_counted is not null and p_counted < 0 then raise exception 'badr:quantity_invalid'; end if;
  if not exists (select 1 from public.stocktakes where id = p_stocktake and status = 'draft') then
    raise exception 'badr:stocktake_closed';
  end if;
  update public.stocktake_items set counted_qty = p_counted
   where stocktake_id = p_stocktake and variant_id = p_variant;
  if not found then raise exception 'badr:variant_unknown'; end if;
end $$;

-- Applies every difference as a recorded "stocktake" movement (counted minus the stock recorded at the start).
create or replace function public.stocktake_complete(p_stocktake uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  st public.stocktakes%rowtype;
  it record;
  v_user text;
  v_adj int := 0; v_uncounted int := 0;
begin
  if not public.has_perm('inventory.adjust') then raise exception 'badr:forbidden'; end if;
  select * into st from public.stocktakes where id = p_stocktake for update;
  if not found or st.status <> 'draft' then raise exception 'badr:stocktake_closed'; end if;
  for it in select * from public.stocktake_items where stocktake_id = p_stocktake loop
    if it.counted_qty is null then
      v_uncounted := v_uncounted + 1;
    elsif it.difference <> 0 and it.variant_id is not null then
      perform public.apply_stock_movement(it.variant_id, 'stocktake', it.difference,
                                          'جرد رقم ' || st.stocktake_no, null, null, null, null, p_stocktake);
      update public.stocktake_items set applied = true where id = it.id;
      v_adj := v_adj + 1;
    end if;
  end loop;
  select coalesce(a.full_name, u.email) into v_user
    from public.admins a left join auth.users u on u.id = a.user_id where a.user_id = auth.uid();
  update public.stocktakes set status = 'completed', completed_at = now(), completed_by_name = v_user where id = p_stocktake;
  return jsonb_build_object('adjusted', v_adj, 'uncounted', v_uncounted);
end $$;

create or replace function public.stocktake_cancel(p_stocktake uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('inventory.adjust') then raise exception 'badr:forbidden'; end if;
  update public.stocktakes set status = 'cancelled' where id = p_stocktake and status = 'draft';
  if not found then raise exception 'badr:stocktake_closed'; end if;
end $$;

-- 8. The shop now refuses to sell more than we have (tracked products only) ---
create or replace function public.quote_order(
  p_items          jsonb,
  p_governorate_id uuid default null,
  p_area_id        uuid default null,
  p_coupon         text default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_lines     jsonb := '[]'::jsonb;
  v_subtotal  numeric(12,2) := 0;
  v_gov       public.governorates%rowtype;
  v_area      public.delivery_areas%rowtype;
  v_fee       numeric(10,2) := null;
  v_gov_name  text := null;
  v_area_name text := null;
  v_offer     public.offers%rowtype;
  v_discount  numeric(12,2) := 0;
  v_label     text := null;
  v_code      text := null;
  v_coupon    text := nullif(btrim(coalesce(p_coupon, '')), '');
  r           record;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then
    raise exception 'badr:items_invalid';
  end if;

  begin
    for r in
      select (e ->> 'variant_id')::uuid as vid, sum((e ->> 'quantity')::numeric) as qty
      from jsonb_array_elements(p_items) e
      group by 1
    loop
      declare
        v   public.product_variants%rowtype;
        p   public.products%rowtype;
        lt  numeric(12,2);
      begin
        select * into v from public.product_variants where id = r.vid and is_active;
        if not found then raise exception 'badr:item_unavailable'; end if;
        select * into p from public.products where id = v.product_id and is_active;
        if not found then raise exception 'badr:item_unavailable'; end if;

        if r.qty is null or r.qty < v.min_quantity
           or r.qty > coalesce(v.max_quantity, 1000)
           or mod(r.qty - v.min_quantity, v.quantity_step) <> 0 then
          raise exception 'badr:quantity_invalid';
        end if;

        -- Stock check (only for products whose stock is being tracked)
        if exists (select 1 from public.inventory i where i.variant_id = v.id and i.track_stock and i.stock_qty < r.qty) then
          raise exception 'badr:out_of_stock' using detail = p.name_ar || coalesce(' - ' || v.label_ar, '');
        end if;

        lt := round(v.price * r.qty, 2);
        v_subtotal := v_subtotal + lt;
        v_lines := v_lines || jsonb_build_object(
          'variant_id', v.id, 'product_id', p.id, 'product_name', p.name_ar,
          'variant_label', v.label_ar, 'unit_ar', v.unit_ar,
          'unit_price', v.price, 'quantity', r.qty, 'line_total', lt);
      end;
    end loop;
  exception
    when invalid_text_representation or numeric_value_out_of_range or null_value_not_allowed then
      raise exception 'badr:items_invalid';
  end;

  -- Delivery
  if p_governorate_id is not null then
    select * into v_gov from public.governorates where id = p_governorate_id and is_active;
    if not found then raise exception 'badr:zone_invalid'; end if;
    v_gov_name := v_gov.name_ar;
    v_fee := v_gov.fee;
    if p_area_id is not null then
      select * into v_area from public.delivery_areas
        where id = p_area_id and governorate_id = v_gov.id and is_active;
      if not found then raise exception 'badr:zone_invalid'; end if;
      v_area_name := v_area.name_ar;
      v_fee := coalesce(v_area.fee, v_gov.fee);
    end if;
  end if;

  -- Discount: a typed code wins; otherwise the best automatic offer.
  if v_coupon is not null then
    select * into v_offer from public.offers
      where lower(code) = lower(v_coupon) and is_active
        and (starts_at is null or starts_at <= now())
        and (ends_at is null or ends_at >= now())
        and (max_uses is null or used_count < max_uses)
        and min_order_amount <= v_subtotal;
    if not found then raise exception 'badr:coupon_invalid'; end if;
  else
    select * into v_offer from public.offers
      where code is null and is_active
        and (starts_at is null or starts_at <= now())
        and (ends_at is null or ends_at >= now())
        and (max_uses is null or used_count < max_uses)
        and min_order_amount <= v_subtotal
      order by case discount_type when 'percent' then round(v_subtotal * discount_value / 100, 2)
                                  else least(discount_value, v_subtotal) end desc
      limit 1;
  end if;

  if v_offer.id is not null then
    v_discount := case v_offer.discount_type
                    when 'percent' then round(v_subtotal * v_offer.discount_value / 100, 2)
                    else least(v_offer.discount_value, v_subtotal) end;
    v_label := v_offer.title_ar;
    v_code  := v_offer.code;
  end if;

  return jsonb_build_object(
    'lines', v_lines,
    'subtotal', v_subtotal,
    'discount', v_discount,
    'discount_label', v_label,
    'coupon_code', v_code,
    'offer_id', v_offer.id,
    'governorate_name', v_gov_name,
    'area_name', v_area_name,
    'delivery_fee', v_fee,
    'delivery_fee_pending', (v_gov_name is not null and v_fee is null),
    'total', v_subtotal - v_discount + coalesce(v_fee, 0)
  );
end;
$$;;

-- 9. Security rules ---------------------------------------------------------
alter table public.suppliers            enable row level security;
alter table public.inventory            enable row level security;
alter table public.inventory_costs      enable row level security;
alter table public.stock_movements      enable row level security;
alter table public.stock_movement_costs enable row level security;
alter table public.fillings             enable row level security;
alter table public.filling_items        enable row level security;
alter table public.filling_costs        enable row level security;
alter table public.stocktakes           enable row level security;
alter table public.stocktake_items      enable row level security;

do $$
declare r record;
begin
  for r in select schemaname, tablename, policyname from pg_policies
            where schemaname = 'public'
              and tablename in ('suppliers','inventory','inventory_costs','stock_movements','stock_movement_costs',
                                'fillings','filling_items','filling_costs','stocktakes','stocktake_items')
  loop execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename); end loop;
end $$;

create policy suppliers_read on public.suppliers for select to authenticated
  using (public.has_perm('suppliers.view') or public.has_perm('purchases.create') or public.has_perm('products.view') or public.has_perm('inventory.view'));
create policy suppliers_ins on public.suppliers for insert to authenticated with check (public.has_perm('suppliers.edit'));
create policy suppliers_upd on public.suppliers for update to authenticated
  using (public.has_perm('suppliers.edit')) with check (public.has_perm('suppliers.edit'));
create policy suppliers_del on public.suppliers for delete to authenticated using (public.has_perm('suppliers.edit'));

create policy inventory_read on public.inventory for select to authenticated
  using (public.has_perm('inventory.view') or public.has_perm('products.view') or public.has_perm('sales.create'));
create policy inventory_upd on public.inventory for update to authenticated
  using (public.has_perm('products.edit') or public.has_perm('inventory.adjust'))
  with check (public.has_perm('products.edit') or public.has_perm('inventory.adjust'));

create policy inventory_costs_read on public.inventory_costs for select to authenticated using (public.has_perm('inventory.cost'));
create policy inventory_costs_ins  on public.inventory_costs for insert to authenticated with check (public.has_perm('inventory.cost'));
create policy inventory_costs_upd  on public.inventory_costs for update to authenticated
  using (public.has_perm('inventory.cost')) with check (public.has_perm('inventory.cost'));

create policy stock_movements_read on public.stock_movements for select to authenticated using (public.has_perm('inventory.view'));
create policy stock_movement_costs_read on public.stock_movement_costs for select to authenticated using (public.has_perm('inventory.cost'));
create policy fillings_read on public.fillings for select to authenticated using (public.has_perm('inventory.view'));
create policy filling_items_read on public.filling_items for select to authenticated using (public.has_perm('inventory.view'));
create policy filling_costs_read on public.filling_costs for select to authenticated using (public.has_perm('inventory.cost'));
create policy stocktakes_read on public.stocktakes for select to authenticated using (public.has_perm('inventory.view'));
create policy stocktake_items_read on public.stocktake_items for select to authenticated using (public.has_perm('inventory.view'));

-- 10. Activity log hooks ----------------------------------------------------
do $$
begin
  drop trigger if exists audit_suppliers on public.suppliers;
  create trigger audit_suppliers after insert or update or delete on public.suppliers
    for each row execute function public.audit_row();
  drop trigger if exists audit_inventory on public.inventory;
  create trigger audit_inventory after update on public.inventory
    for each row execute function public.audit_row('variant_id');
  drop trigger if exists audit_inventory_costs on public.inventory_costs;
  create trigger audit_inventory_costs after insert or update on public.inventory_costs
    for each row execute function public.audit_row('variant_id');
  drop trigger if exists audit_stock_movements on public.stock_movements;
  create trigger audit_stock_movements after insert on public.stock_movements
    for each row execute function public.audit_row();
  drop trigger if exists audit_fillings on public.fillings;
  create trigger audit_fillings after insert on public.fillings
    for each row execute function public.audit_row();
  drop trigger if exists audit_stocktakes on public.stocktakes;
  create trigger audit_stocktakes after insert or update on public.stocktakes
    for each row execute function public.audit_row();
end $$;

-- 11. Table privileges + function rights ------------------------------------
revoke all on public.suppliers, public.inventory, public.inventory_costs, public.stock_movements,
  public.stock_movement_costs, public.fillings, public.filling_items, public.filling_costs,
  public.stocktakes, public.stocktake_items from public, anon, authenticated;
grant select on public.suppliers, public.inventory, public.inventory_costs, public.stock_movements,
  public.stock_movement_costs, public.fillings, public.filling_items, public.filling_costs,
  public.stocktakes, public.stocktake_items to authenticated;
grant insert, update, delete on public.suppliers to authenticated;
grant update on public.inventory to authenticated;
grant insert, update on public.inventory_costs to authenticated;

revoke all on function public.apply_stock_movement(uuid, text, numeric, text, numeric, uuid, uuid, uuid, uuid, uuid, int),
  public.inventory_autocreate(), public.inventory_guard(), public.stock_movements_immutable()
  from public, anon, authenticated;
revoke all on function public.stock_move(uuid, text, numeric, text, numeric),
  public.record_filling(uuid, numeric, jsonb, numeric, text, text),
  public.stocktake_start(text, uuid[]), public.stocktake_count(uuid, uuid, numeric),
  public.stocktake_complete(uuid), public.stocktake_cancel(uuid) from public, anon, authenticated;
grant execute on function public.stock_move(uuid, text, numeric, text, numeric),
  public.record_filling(uuid, numeric, jsonb, numeric, text, text),
  public.stocktake_start(text, uuid[]), public.stocktake_count(uuid, uuid, numeric),
  public.stocktake_complete(uuid), public.stocktake_cancel(uuid) to authenticated;
revoke all on function public.quote_order(jsonb, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.quote_order(jsonb, uuid, uuid, text) to anon, authenticated;
