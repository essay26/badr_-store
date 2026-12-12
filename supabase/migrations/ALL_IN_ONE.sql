-- BADR ERP: ALL MIGRATIONS IN ONE FILE (10 + 20 + 30 + 40 + 50). Run the backup first. Safe to re-run.

-- ################ 10_staff_roles_permissions.sql ################
-- =====================================================================
-- BADR ERP  |  Migration 10: staff accounts, roles, permissions, activity log
--
-- ADDITIVE and re-runnable. It never deletes your products, orders or settings.
-- Your current admin account automatically becomes the OWNER.
-- It refuses to run unless a backup from the last 24 hours exists
-- (run supabase/backup/01_backup_snapshot.sql first).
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

-- 1. Staff = the existing "admins" table, extended ----------------------
alter table public.admins add column if not exists role       text    not null default 'owner';
alter table public.admins add column if not exists full_name  text;
alter table public.admins add column if not exists is_active  boolean not null default true;
alter table public.admins add column if not exists created_by uuid;
alter table public.admins add column if not exists updated_at timestamptz not null default now();
-- Rows that existed before this migration got 'owner' above. New rows default to the weakest role.
alter table public.admins alter column role set default 'employee';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'admins_role_check') then
    alter table public.admins add constraint admins_role_check check (role in ('owner','manager','employee'));
  end if;
end $$;

-- 2. Permission catalogue + per-person grants ------------------------------
create table if not exists public.permission_catalog (
  key        text primary key,
  group_ar   text not null,
  label_ar   text not null,
  sort_order int  not null default 0
);

insert into public.permission_catalog (key, group_ar, label_ar, sort_order) values
 ('dashboard.view',    'لوحة المعلومات', 'عرض لوحة المعلومات', 10),
 ('finance.view',      'لوحة المعلومات', 'عرض الأرقام المالية (الإيرادات والتكلفة والأرباح)', 11),
 ('products.view',     'المنتجات', 'عرض المنتجات', 20),
 ('products.edit',     'المنتجات', 'إضافة وتعديل المنتجات والأسعار والصور', 21),
 ('products.archive',  'المنتجات', 'أرشفة وحذف المنتجات', 22),
 ('inventory.view',    'المخزون', 'عرض المخزون وحركته', 30),
 ('inventory.adjust',  'المخزون', 'تسجيل حركات المخزون والتعبئة والجرد', 31),
 ('inventory.cost',    'المخزون', 'عرض أسعار الشراء وقيمة المخزون', 32),
 ('customers.view',    'العملاء', 'عرض العملاء وبياناتهم', 40),
 ('customers.edit',    'العملاء', 'إضافة وتعديل وأرشفة العملاء', 41),
 ('customers.balances','العملاء', 'عرض مديونيات العملاء وكشوف الحساب', 42),
 ('sales.view',        'المبيعات', 'عرض الطلبات والفواتير', 50),
 ('sales.create',      'المبيعات', 'تسجيل عمليات بيع جديدة', 51),
 ('sales.edit',        'المبيعات', 'تغيير حالة الطلب وبياناته وملاحظاته', 52),
 ('sales.cancel',      'المبيعات', 'إلغاء الطلبات وتسجيل المرتجعات', 53),
 ('payments.record',   'المدفوعات', 'تسجيل المدفوعات المستلمة', 60),
 ('suppliers.view',    'الموردون', 'عرض الموردين والمشتريات (يتضمن أسعار الشراء)', 70),
 ('suppliers.edit',    'الموردون', 'إضافة وتعديل الموردين وإلغاء المشتريات', 71),
 ('purchases.create',  'الموردون', 'تسجيل مشتريات ومدفوعات الموردين', 72),
 ('suppliers.balances','الموردون', 'عرض مديونيات الموردين وكشوف الحساب', 73),
 ('expenses.view',     'المصروفات', 'عرض المصروفات', 80),
 ('expenses.create',   'المصروفات', 'تسجيل مصروف جديد', 81),
 ('expenses.manage',   'المصروفات', 'تعديل وحذف المصروفات', 82),
 ('reports.view',      'التقارير', 'التقارير التشغيلية (مبيعات، مخزون، عملاء)', 90),
 ('reports.financial', 'التقارير', 'التقارير المالية (الأرباح والخسائر والديون)', 91),
 ('store.manage',      'المتجر', 'إدارة المتجر (التصنيفات، العروض، التوصيل، الصفحة الرئيسية، الإعدادات)', 100),
 ('logs.view',         'الأمان', 'عرض سجل النشاط', 110)
on conflict (key) do update set group_ar = excluded.group_ar, label_ar = excluded.label_ar, sort_order = excluded.sort_order;

create table if not exists public.staff_permissions (
  user_id    uuid not null references public.admins (user_id) on delete cascade,
  permission text not null references public.permission_catalog (key) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, permission)
);

-- 3. Who is allowed to do what (used by every security rule) ----------------
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid() and a.is_active);
$$;

-- Kept under its old name because existing rules and the storage rules call it.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_staff();
$$;

create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid() and a.is_active and a.role = 'owner');
$$;

create or replace function public.has_perm(p text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admins a
    where a.user_id = auth.uid() and a.is_active
      and (a.role = 'owner'
           or exists (select 1 from public.staff_permissions sp where sp.user_id = a.user_id and sp.permission = p))
  );
$$;

-- 4. Activity log (append-only) ------------------------------------------------
create table if not exists public.activity_log (
  id         bigint generated always as identity primary key,
  user_id    uuid,
  user_name  text,
  action     text not null,
  entity     text,
  entity_id  text,
  details    jsonb,
  created_at timestamptz not null default now()
);
create index if not exists activity_log_created_idx on public.activity_log (created_at desc);
create index if not exists activity_log_user_idx    on public.activity_log (user_id, created_at desc);
create index if not exists activity_log_entity_idx  on public.activity_log (entity, entity_id);

create or replace function public.activity_log_immutable()
returns trigger language plpgsql as $$
begin
  raise exception 'badr:log_immutable';
end $$;
drop trigger if exists activity_log_no_change on public.activity_log;
create trigger activity_log_no_change before update or delete on public.activity_log
  for each row execute function public.activity_log_immutable();

-- Generic recorder, attached to the important tables below.
create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_key  text := coalesce(tg_argv[0], 'id');
  v_old  jsonb;
  v_new  jsonb;
  v_diff jsonb;
  v_id   text;
  v_name text;
begin
  if tg_op = 'DELETE' then
    v_old := to_jsonb(old); v_id := v_old ->> v_key;
  elsif tg_op = 'INSERT' then
    v_new := to_jsonb(new); v_id := v_new ->> v_key;
  else
    v_old := to_jsonb(old); v_new := to_jsonb(new); v_id := v_new ->> v_key;
    select jsonb_object_agg(k, jsonb_build_object('old', v_old -> k, 'new', v_new -> k)) into v_diff
      from jsonb_object_keys(v_new) k
     where (v_old -> k) is distinct from (v_new -> k)
       -- bookkeeping columns that the system keeps up to date by itself are not worth logging
       and k not in ('updated_at','paid_amount','returned_amount','stock_state','stock_cycle','billed_at',
                     'invoice_no','used_count','stock_qty');
    if v_diff is null then return new; end if;
  end if;

  select coalesce(a.full_name, u.email) into v_name from public.admins a left join auth.users u on u.id = a.user_id where a.user_id = auth.uid();
  insert into public.activity_log (user_id, user_name, action, entity, entity_id, details)
  values (auth.uid(), v_name, lower(tg_op), tg_table_name, v_id,
          case tg_op when 'UPDATE' then v_diff when 'INSERT' then v_new else v_old end);

  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

create or replace function public.log_login()
returns void language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if not public.is_staff() then raise exception 'badr:forbidden'; end if;
  select coalesce(a.full_name, u.email) into v_name from public.admins a left join auth.users u on u.id = a.user_id where a.user_id = auth.uid();
  insert into public.activity_log (user_id, user_name, action, entity, entity_id)
  values (auth.uid(), v_name, 'login', 'auth', auth.uid()::text);
end $$;

-- Attach the recorder (re-runnable).
do $$
declare t text;
begin
  foreach t in array array['products','product_variants','categories','settings','offers','governorates',
                           'delivery_areas','banners','home_sections','testimonials','orders']
  loop
    execute format('drop trigger if exists audit_%1$s on public.%1$I', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$I
                    for each row execute function public.audit_row()', t);
  end loop;
  -- order_items are written by the system when an order is placed; not audited line by line.
end $$;

drop trigger if exists audit_admins on public.admins;
create trigger audit_admins after insert or update or delete on public.admins
  for each row execute function public.audit_row('user_id');
drop trigger if exists audit_staff_permissions on public.staff_permissions;
create trigger audit_staff_permissions after insert or delete on public.staff_permissions
  for each row execute function public.audit_row('user_id');

-- 5. Never lose the last owner ------------------------------------------------
create or replace function public.guard_last_owner()
returns trigger language plpgsql as $$
begin
  if old.role = 'owner' and old.is_active
     and (tg_op = 'DELETE' or new.role <> 'owner' or not new.is_active)
     and not exists (select 1 from public.admins a where a.role = 'owner' and a.is_active and a.user_id <> old.user_id) then
    raise exception 'badr:last_owner';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists admins_guard_last_owner on public.admins;
create trigger admins_guard_last_owner before update or delete on public.admins
  for each row execute function public.guard_last_owner();

drop trigger if exists admins_touch on public.admins;
create trigger admins_touch before update on public.admins
  for each row execute function public.touch_updated_at();

-- 6. Owner-only staff management --------------------------------------------
-- Employees can NEVER write to admins / staff_permissions directly (no write rights exist).
-- The owner's screen calls this function; it re-checks that the caller is an active owner.
create or replace function public.staff_save(
  p_user_id     uuid,
  p_full_name   text,
  p_role        text,
  p_is_active   boolean,
  p_permissions text[]
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_existing public.admins%rowtype;
  v_perm text;
begin
  if not public.is_owner() then raise exception 'badr:forbidden'; end if;
  if p_role not in ('manager','employee') then raise exception 'badr:role_invalid'; end if;
  if char_length(btrim(coalesce(p_full_name,''))) < 2 then raise exception 'badr:name_invalid'; end if;
  if not exists (select 1 from auth.users where id = p_user_id) then raise exception 'badr:user_unknown'; end if;

  select * into v_existing from public.admins where user_id = p_user_id;
  if found and v_existing.role = 'owner' then raise exception 'badr:owner_protected'; end if;

  for v_perm in select unnest(coalesce(p_permissions, '{}')) loop
    if not exists (select 1 from public.permission_catalog where key = v_perm) then
      raise exception 'badr:permission_unknown';
    end if;
  end loop;

  insert into public.admins (user_id, role, full_name, is_active, created_by)
  values (p_user_id, p_role, btrim(p_full_name), coalesce(p_is_active, true), auth.uid())
  on conflict (user_id) do update
    set role = excluded.role, full_name = excluded.full_name, is_active = excluded.is_active;

  delete from public.staff_permissions where user_id = p_user_id;
  insert into public.staff_permissions (user_id, permission)
    select p_user_id, x from (select distinct unnest(coalesce(p_permissions, '{}')) as x) s;
end $$;

create or replace function public.staff_remove(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'badr:forbidden'; end if;
  if exists (select 1 from public.admins where user_id = p_user_id and role = 'owner') then
    raise exception 'badr:owner_protected';
  end if;
  delete from public.admins where user_id = p_user_id;
end $$;

-- 7. Security rules (RLS) for the EXISTING tables, now permission-based ----
alter table public.permission_catalog enable row level security;
alter table public.staff_permissions  enable row level security;
alter table public.activity_log       enable row level security;

do $$
declare r record;
begin
  for r in select schemaname, tablename, policyname from pg_policies
            where schemaname = 'public'
              and tablename in ('admins','settings','categories','products','product_images','product_variants',
                                'governorates','delivery_areas','offers','banners','home_sections','testimonials',
                                'orders','order_items','permission_catalog','staff_permissions','activity_log')
  loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

-- Public (website visitors): unchanged -- read-only access to what is meant to be visible.
create policy settings_public_read     on public.settings         for select to anon, authenticated using (true);
create policy categories_public_read   on public.categories       for select to anon, authenticated using (is_active);
create policy products_public_read     on public.products         for select to anon, authenticated using (is_active);
create policy product_images_public    on public.product_images   for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.is_active));
create policy variants_public_read     on public.product_variants for select to anon, authenticated
  using (is_active and exists (select 1 from public.products p where p.id = product_id and p.is_active));
create policy governorates_public_read on public.governorates     for select to anon, authenticated using (is_active);
create policy areas_public_read        on public.delivery_areas   for select to anon, authenticated
  using (is_active and exists (select 1 from public.governorates g where g.id = governorate_id and g.is_active));
create policy banners_public_read      on public.banners          for select to anon, authenticated
  using (is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now()));
create policy sections_public_read     on public.home_sections    for select to anon, authenticated using (is_active);
create policy testimonials_public_read on public.testimonials     for select to anon, authenticated using (is_active);

-- Store-content tables: everything for people with "store.manage".
do $$
declare t text;
begin
  foreach t in array array['settings','categories','governorates','delivery_areas','offers','banners','home_sections','testimonials']
  loop
    execute format('create policy %I on public.%I for all to authenticated
                    using (public.has_perm(''store.manage'')) with check (public.has_perm(''store.manage''))', t || '_staff_all', t);
  end loop;
end $$;

-- Products: read by anyone who needs the catalogue at work; write by permission.
create policy products_staff_read on public.products for select to authenticated
  using (public.has_perm('products.view') or public.has_perm('inventory.view') or public.has_perm('sales.create'));
create policy products_staff_ins  on public.products for insert to authenticated with check (public.has_perm('products.edit'));
create policy products_staff_upd  on public.products for update to authenticated
  using (public.has_perm('products.edit')) with check (public.has_perm('products.edit'));
create policy products_staff_del  on public.products for delete to authenticated using (public.has_perm('products.archive'));

create policy product_images_staff_read on public.product_images for select to authenticated
  using (public.has_perm('products.view') or public.has_perm('inventory.view') or public.has_perm('sales.create'));
create policy product_images_staff_ins on public.product_images for insert to authenticated with check (public.has_perm('products.edit'));
create policy product_images_staff_upd on public.product_images for update to authenticated
  using (public.has_perm('products.edit')) with check (public.has_perm('products.edit'));
create policy product_images_staff_del on public.product_images for delete to authenticated using (public.has_perm('products.edit'));

create policy variants_staff_read on public.product_variants for select to authenticated
  using (public.has_perm('products.view') or public.has_perm('inventory.view') or public.has_perm('sales.create'));
create policy variants_staff_ins on public.product_variants for insert to authenticated with check (public.has_perm('products.edit'));
create policy variants_staff_upd on public.product_variants for update to authenticated
  using (public.has_perm('products.edit')) with check (public.has_perm('products.edit'));
create policy variants_staff_del on public.product_variants for delete to authenticated using (public.has_perm('products.edit'));

-- Orders: customer data is only for people who may see sales.
create policy orders_staff_read on public.orders for select to authenticated using (public.has_perm('sales.view'));
create policy orders_staff_upd  on public.orders for update to authenticated
  using (public.has_perm('sales.edit')) with check (public.has_perm('sales.edit'));
create policy orders_owner_del  on public.orders for delete to authenticated using (public.is_owner());
create policy order_items_staff_read on public.order_items for select to authenticated using (public.has_perm('sales.view'));

-- Staff tables: you may see your own row; the owner sees everyone. Nobody writes directly.
create policy admins_read on public.admins for select to authenticated
  using (user_id = auth.uid() or public.is_owner());
create policy staff_permissions_read on public.staff_permissions for select to authenticated
  using (user_id = auth.uid() or public.is_owner());
create policy permission_catalog_read on public.permission_catalog for select to authenticated using (true);
create policy activity_log_read on public.activity_log for select to authenticated using (public.has_perm('logs.view'));

-- Image storage: whoever manages products or the store may upload.
drop policy if exists media_admin_insert on storage.objects;
drop policy if exists media_admin_update on storage.objects;
drop policy if exists media_admin_delete on storage.objects;
create policy media_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (public.has_perm('products.edit') or public.has_perm('store.manage')));
create policy media_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'media' and (public.has_perm('products.edit') or public.has_perm('store.manage')))
  with check (bucket_id = 'media' and (public.has_perm('products.edit') or public.has_perm('store.manage')));
create policy media_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (public.has_perm('products.edit') or public.has_perm('store.manage')));

-- 8. Table privileges for the new tables + function rights ------------------
revoke all on public.permission_catalog, public.staff_permissions, public.activity_log from public, anon, authenticated;
grant select on public.permission_catalog, public.staff_permissions, public.activity_log to authenticated;
revoke insert, update, delete on public.admins from authenticated;
-- Orders: staff may update/delete (rules above decide), nobody inserts directly (orders are created by functions).
revoke insert on public.orders from authenticated;
revoke insert, update, delete on public.order_items from authenticated;

revoke all on function public.is_staff(), public.is_admin(), public.is_owner(), public.has_perm(text),
  public.log_login(), public.staff_save(uuid, text, text, boolean, text[]), public.staff_remove(uuid),
  public.audit_row(), public.activity_log_immutable(), public.guard_last_owner() from public, anon, authenticated;
grant execute on function public.is_staff(), public.is_admin(), public.is_owner(), public.has_perm(text) to anon, authenticated;
grant execute on function public.log_login(), public.staff_save(uuid, text, text, boolean, text[]), public.staff_remove(uuid) to authenticated;

-- ################ 20_inventory.sql ################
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

-- ################ 30_customers_suppliers_purchases.sql ################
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

-- ################ 40_sales_payments_returns.sql ################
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

-- ################ 50_expenses_finance.sql ################
-- =====================================================================
-- BADR ERP  |  Migration 50: expenses, opening cash balance, cash position
-- ADDITIVE and re-runnable. Needs migrations 10-40 and a backup from the last 24 hours.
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

-- 1. Expenses -----------------------------------------------------------------------
create table if not exists public.expense_categories (
  id         uuid primary key default gen_random_uuid(),
  name_ar    text not null check (char_length(btrim(name_ar)) between 2 and 60),
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists expense_categories_name_key on public.expense_categories (lower(btrim(name_ar)));

create table if not exists public.expenses (
  id           uuid primary key default gen_random_uuid(),
  category_id  uuid not null references public.expense_categories (id) on delete restrict,
  amount       numeric(12,2) not null check (amount > 0),
  expense_date date not null default (now() at time zone 'Africa/Cairo')::date,
  description  text,
  method       text not null default 'cash' check (method in ('cash','instapay','wallet','bank_transfer','card','other')),
  idem_key     text unique,
  user_id      uuid,
  user_name    text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists expenses_date_idx on public.expenses (expense_date desc);
create index if not exists expenses_category_idx on public.expenses (category_id);
drop trigger if exists expenses_touch on public.expenses;
create trigger expenses_touch before update on public.expenses
  for each row execute function public.touch_updated_at();

-- Who recorded an expense can never be rewritten.
create or replace function public.expenses_keep_author()
returns trigger language plpgsql as $$
begin
  new.user_id := old.user_id; new.user_name := old.user_name; new.created_at := old.created_at; new.idem_key := old.idem_key;
  return new;
end $$;
drop trigger if exists expenses_keep_author_trg on public.expenses;
create trigger expenses_keep_author_trg before update on public.expenses
  for each row execute function public.expenses_keep_author();

create or replace function public.record_expense(
  p_category uuid, p_amount numeric, p_date date default null, p_description text default null,
  p_method text default 'cash', p_idem text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_user text;
begin
  if not public.has_perm('expenses.create') then raise exception 'badr:forbidden'; end if;
  if p_idem is not null then
    select id into v_id from public.expenses where idem_key = p_idem;
    if found then return v_id; end if;
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then raise exception 'badr:amount_invalid'; end if;
  if p_method not in ('cash','instapay','wallet','bank_transfer','card','other') then raise exception 'badr:method_invalid'; end if;
  if not exists (select 1 from public.expense_categories where id = p_category and is_active) then raise exception 'badr:category_unknown'; end if;
  if p_date is not null and (p_date > (now() at time zone 'Africa/Cairo')::date + 1) then raise exception 'badr:date_invalid'; end if;
  select coalesce(a.full_name, u.email) into v_user
    from public.admins a left join auth.users u on u.id = a.user_id where a.user_id = auth.uid();
  insert into public.expenses (category_id, amount, expense_date, description, method, idem_key, user_id, user_name)
  values (p_category, p_amount, coalesce(p_date, (now() at time zone 'Africa/Cairo')::date),
          nullif(btrim(coalesce(p_description, '')), ''), p_method, p_idem, auth.uid(), v_user)
  returning id into v_id;
  return v_id;
end $$;

-- 2. Opening cash balance (private) -----------------------------------------------------
create table if not exists public.finance_settings (
  id              int primary key default 1 check (id = 1),
  opening_balance numeric(14,2) not null default 0,
  opening_date    date,
  updated_at      timestamptz not null default now()
);
insert into public.finance_settings (id) values (1) on conflict do nothing;
drop trigger if exists finance_settings_touch on public.finance_settings;
create trigger finance_settings_touch before update on public.finance_settings
  for each row execute function public.touch_updated_at();

-- Money in and out, per payment method, from the opening date onward.
-- received = customer payments, refunded = money given back, suppliers = paid to suppliers, expenses = costs paid.
create or replace function public.cash_position()
returns table (method text, received numeric, refunded numeric, suppliers numeric, expenses numeric, net numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_from date; v_open numeric;
begin
  if not public.has_perm('finance.view') then raise exception 'badr:forbidden'; end if;
  select opening_date, opening_balance into v_from, v_open from public.finance_settings where id = 1;
  return query
  select t.method, t.received, t.refunded, t.suppliers, t.expenses, t.net from (
    with m(method) as (values ('cash'),('instapay'),('wallet'),('bank_transfer'),('card'),('other')),
    x as (
      select m.method,
        coalesce((select sum(p.amount) from public.customer_payments p where p.method = m.method and p.kind = 'payment'
                   and (v_from is null or (p.paid_at at time zone 'Africa/Cairo')::date >= v_from)), 0) as rec,
        coalesce((select sum(p.amount) from public.customer_payments p where p.method = m.method and p.kind = 'refund'
                   and (v_from is null or (p.paid_at at time zone 'Africa/Cairo')::date >= v_from)), 0) as ref,
        coalesce((select sum(s.amount) from public.supplier_payments s where s.method = m.method
                   and (v_from is null or (s.paid_at at time zone 'Africa/Cairo')::date >= v_from)), 0) as sup,
        coalesce((select sum(e.amount) from public.expenses e where e.method = m.method
                   and (v_from is null or e.expense_date >= v_from)), 0) as exp
      from m)
    select x.method, x.rec as received, x.ref as refunded, x.sup as suppliers, x.exp as expenses,
           x.rec - x.ref - x.sup - x.exp + case when x.method = 'cash' then coalesce(v_open, 0) else 0 end as net
      from x
    union all
    select 'total', sum(x.rec), sum(x.ref), sum(x.sup), sum(x.exp), sum(x.rec - x.ref - x.sup - x.exp) + coalesce(v_open, 0) from x
  ) t
  order by (t.method = 'total'), t.method;
end $$;

-- 3. Security rules ----------------------------------------------------------------------
alter table public.expense_categories enable row level security;
alter table public.expenses           enable row level security;
alter table public.finance_settings   enable row level security;
do $$
declare r record;
begin
  for r in select schemaname, tablename, policyname from pg_policies
            where schemaname = 'public' and tablename in ('expense_categories','expenses','finance_settings')
  loop execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename); end loop;
end $$;

create policy expense_categories_read on public.expense_categories for select to authenticated
  using (public.has_perm('expenses.view') or public.has_perm('expenses.create'));
create policy expense_categories_ins on public.expense_categories for insert to authenticated
  with check (public.has_perm('expenses.create'));
create policy expense_categories_upd on public.expense_categories for update to authenticated
  using (public.has_perm('expenses.manage')) with check (public.has_perm('expenses.manage'));
create policy expenses_read on public.expenses for select to authenticated using (public.has_perm('expenses.view'));
create policy expenses_upd  on public.expenses for update to authenticated
  using (public.has_perm('expenses.manage')) with check (public.has_perm('expenses.manage'));
create policy expenses_del  on public.expenses for delete to authenticated using (public.has_perm('expenses.manage'));
create policy finance_settings_read on public.finance_settings for select to authenticated using (public.has_perm('finance.view'));
create policy finance_settings_upd  on public.finance_settings for update to authenticated
  using (public.is_owner()) with check (public.is_owner());

do $$
begin
  drop trigger if exists audit_expenses on public.expenses;
  create trigger audit_expenses after insert or update or delete on public.expenses
    for each row execute function public.audit_row();
  drop trigger if exists audit_expense_categories on public.expense_categories;
  create trigger audit_expense_categories after insert or update on public.expense_categories
    for each row execute function public.audit_row();
  drop trigger if exists audit_finance_settings on public.finance_settings;
  create trigger audit_finance_settings after update on public.finance_settings
    for each row execute function public.audit_row();
end $$;

revoke all on public.expense_categories, public.expenses, public.finance_settings from public, anon, authenticated;
grant select on public.expense_categories, public.expenses, public.finance_settings to authenticated;
grant insert, update on public.expense_categories to authenticated;
grant update, delete on public.expenses to authenticated;
grant update on public.finance_settings to authenticated;

revoke all on function public.expenses_keep_author() from public, anon, authenticated;
revoke all on function public.record_expense(uuid, numeric, date, text, text, text), public.cash_position()
  from public, anon, authenticated;
grant execute on function public.record_expense(uuid, numeric, date, text, text, text), public.cash_position() to authenticated;
