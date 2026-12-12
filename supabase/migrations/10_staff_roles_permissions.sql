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
