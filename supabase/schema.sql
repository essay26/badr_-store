-- =====================================================================
-- BADR store — database schema, Row Level Security, order functions
-- Run this ONCE in Supabase -> SQL Editor (new query -> paste -> Run).
-- Then run seed.sql. It is safe to re-run (uses IF NOT EXISTS / OR REPLACE).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Admins
-- Only users listed here can change anything. Rows are added by YOU in the
-- SQL editor (see create_first_admin.sql) — never from the website.
-- ---------------------------------------------------------------------
create table if not exists public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid());
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Store settings (always exactly one row, id = 1)
-- ---------------------------------------------------------------------
create table if not exists public.settings (
  id                int primary key default 1 check (id = 1),
  brand_name_ar     text not null default 'بدر',
  brand_name_en     text not null default 'BADR',
  tagline_ar        text,
  logo_url          text,
  whatsapp_number   text not null default '201036369264',  -- international format, digits only
  phone             text,
  email             text,
  address_ar        text,
  working_hours_ar  text,
  instagram_url     text,
  facebook_url      text,
  tiktok_url        text,
  announcement_ar   text,                                  -- thin bar at the top of the site
  footer_note_ar    text,
  seo_title         text,
  seo_description   text,
  updated_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. Catalogue
-- ---------------------------------------------------------------------
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name_ar     text not null check (char_length(name_ar) between 1 and 80),
  image_url   text,
  sort_order  int not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.products (
  id              uuid primary key default gen_random_uuid(),
  category_id     uuid references public.categories (id) on delete set null,
  slug            text not null unique,
  name_ar         text not null check (char_length(name_ar) between 1 and 120),
  description_ar  text,
  image_url       text,
  is_active       boolean not null default true,
  is_featured     boolean not null default false,
  sort_order      int not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists products_category_idx on public.products (category_id);

drop trigger if exists products_touch on public.products;
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

create table if not exists public.product_images (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products (id) on delete cascade,
  url         text not null,
  sort_order  int not null default 0
);
create index if not exists product_images_product_idx on public.product_images (product_id);

-- A "variant" is a purchasable size/package with its own price.
-- Every product has at least one. label_ar may be empty for single-size products.
create table if not exists public.product_variants (
  id               uuid primary key default gen_random_uuid(),
  product_id       uuid not null references public.products (id) on delete cascade,
  label_ar         text,
  price            numeric(10,2) not null check (price >= 0),
  compare_at_price numeric(10,2) check (compare_at_price is null or compare_at_price >= 0),
  unit_ar          text,                                    -- e.g. كجم, when quantity is a weight
  min_quantity     numeric(10,2) not null default 1 check (min_quantity > 0),
  quantity_step    numeric(10,2) not null default 1 check (quantity_step > 0),
  max_quantity     numeric(10,2) check (max_quantity is null or max_quantity >= min_quantity),
  is_active        boolean not null default true,
  sort_order       int not null default 0,
  created_at       timestamptz not null default now()
);
create index if not exists product_variants_product_idx on public.product_variants (product_id);

-- ---------------------------------------------------------------------
-- 4. Delivery (fee NULL = "not set yet": the customer is told it will be
-- confirmed on WhatsApp, and no fee is invented)
-- ---------------------------------------------------------------------
create table if not exists public.governorates (
  id          uuid primary key default gen_random_uuid(),
  name_ar     text not null unique,
  fee         numeric(10,2) check (fee is null or fee >= 0),
  sort_order  int not null default 0,
  is_active   boolean not null default true
);

create table if not exists public.delivery_areas (
  id              uuid primary key default gen_random_uuid(),
  governorate_id  uuid not null references public.governorates (id) on delete cascade,
  name_ar         text not null,
  fee             numeric(10,2) check (fee is null or fee >= 0),  -- NULL = use the governorate fee
  sort_order      int not null default 0,
  is_active       boolean not null default true,
  unique (governorate_id, name_ar)
);

-- ---------------------------------------------------------------------
-- 5. Offers / discount codes
-- code NULL  => applied automatically when the conditions are met
-- code set   => customer must type the code at checkout
-- ---------------------------------------------------------------------
create table if not exists public.offers (
  id                uuid primary key default gen_random_uuid(),
  title_ar          text not null,
  code              text unique,
  discount_type     text not null check (discount_type in ('percent', 'fixed')),
  discount_value    numeric(10,2) not null check (discount_value > 0),
  min_order_amount  numeric(10,2) not null default 0 check (min_order_amount >= 0),
  starts_at         timestamptz,
  ends_at           timestamptz,
  max_uses          int check (max_uses is null or max_uses > 0),   -- NULL = unlimited
  used_count        int not null default 0,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  check (discount_type <> 'percent' or discount_value <= 100)
);
create unique index if not exists offers_code_lower_idx on public.offers (lower(code));

-- ---------------------------------------------------------------------
-- 6. Homepage content
-- ---------------------------------------------------------------------
create table if not exists public.banners (
  id           uuid primary key default gen_random_uuid(),
  title_ar     text,
  subtitle_ar  text,
  image_url    text,
  button_text  text,
  button_url   text,
  starts_at    timestamptz,
  ends_at      timestamptz,
  is_active    boolean not null default true,
  sort_order   int not null default 0
);

create table if not exists public.home_sections (
  id           uuid primary key default gen_random_uuid(),
  type         text not null check (type in
                 ('hero','featured_products','categories','features','about','banners','testimonials','contact','custom')),
  title        text,
  subtitle     text,
  body         text,
  image_url    text,
  button_text  text,
  button_url   text,
  items        jsonb not null default '[]'::jsonb,   -- used by "features": [{title, text}]
  is_active    boolean not null default true,
  sort_order   int not null default 0
);

create table if not exists public.testimonials (
  id             uuid primary key default gen_random_uuid(),
  customer_name  text not null,
  body           text not null,
  rating         int check (rating is null or rating between 1 and 5),
  is_active      boolean not null default true,
  sort_order     int not null default 0,
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 7. Orders (customers can NEVER read these; only admins can)
-- ---------------------------------------------------------------------
create sequence if not exists public.order_number_seq start 1001;

create table if not exists public.orders (
  id               uuid primary key default gen_random_uuid(),
  order_no         bigint not null unique,
  order_code       text not null unique,
  customer_name    text not null,
  phone            text not null,
  governorate_name text not null,
  area_name        text not null,
  address          text not null,
  notes            text,
  subtotal         numeric(12,2) not null,
  discount_amount  numeric(12,2) not null default 0,
  discount_label   text,
  coupon_code      text,
  delivery_fee     numeric(10,2),             -- NULL = to be confirmed with the customer
  total            numeric(12,2) not null,
  status           text not null default 'pending'
                     check (status in ('pending','confirmed','shipped','delivered','cancelled')),
  admin_notes      text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists orders_created_idx on public.orders (created_at desc);
create index if not exists orders_status_idx on public.orders (status);
create index if not exists orders_phone_idx on public.orders (phone);

drop trigger if exists orders_touch on public.orders;
create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();

create table if not exists public.order_items (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references public.orders (id) on delete cascade,
  product_id     uuid references public.products (id) on delete set null,
  variant_id     uuid references public.product_variants (id) on delete set null,
  product_name   text not null,
  variant_label  text,
  unit_ar        text,
  unit_price     numeric(10,2) not null,
  quantity       numeric(10,2) not null,
  line_total     numeric(12,2) not null
);
create index if not exists order_items_order_idx on public.order_items (order_id);

-- ---------------------------------------------------------------------
-- 8. Row Level Security
-- ---------------------------------------------------------------------
alter table public.admins           enable row level security;
alter table public.settings         enable row level security;
alter table public.categories       enable row level security;
alter table public.products         enable row level security;
alter table public.product_images   enable row level security;
alter table public.product_variants enable row level security;
alter table public.governorates     enable row level security;
alter table public.delivery_areas   enable row level security;
alter table public.offers           enable row level security;
alter table public.banners          enable row level security;
alter table public.home_sections    enable row level security;
alter table public.testimonials     enable row level security;
alter table public.orders           enable row level security;
alter table public.order_items      enable row level security;

-- Start clean so the script can be re-run.
do $$
declare r record;
begin
  for r in select schemaname, tablename, policyname from pg_policies where schemaname = 'public' loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

-- An admin may read their own row (used by the dashboard to confirm access). Nobody can write it from the app.
create policy admins_self_read on public.admins for select to authenticated using (user_id = auth.uid());

-- Administrators: full access to everything.
do $$
declare t text;
begin
  foreach t in array array['settings','categories','products','product_images','product_variants',
                           'governorates','delivery_areas','offers','banners','home_sections',
                           'testimonials','orders','order_items']
  loop
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',
      t || '_admin_all', t);
  end loop;
end $$;

-- Public (website visitors): read-only access to what is meant to be visible.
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
-- NOTE: no public policy on offers, orders, order_items or admins => invisible to visitors.

-- Table privileges (RLS above still decides which rows).
-- Start from nothing: Supabase grants everything by default, we only re-grant what is needed.
revoke all on all tables in schema public from anon, authenticated;
grant select on public.settings, public.categories, public.products, public.product_images,
  public.product_variants, public.governorates, public.delivery_areas, public.banners,
  public.home_sections, public.testimonials to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on public.admins from authenticated;
revoke all on all functions in schema public from anon, authenticated;

-- ---------------------------------------------------------------------
-- 9. Checkout: price quote + order placement
-- All prices, discounts and delivery fees are recomputed HERE from the
-- database. The browser can never choose its own price.
-- ---------------------------------------------------------------------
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
$$;

create or replace function public.place_order(
  p_items          jsonb,
  p_name           text,
  p_phone          text,
  p_governorate_id uuid,
  p_area_id        uuid,
  p_area_text      text,
  p_address        text,
  p_notes          text default null,
  p_coupon         text default null
) returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_name   text := btrim(coalesce(p_name, ''));
  v_phone  text;
  v_addr   text := btrim(coalesce(p_address, ''));
  v_notes  text := nullif(btrim(coalesce(p_notes, '')), '');
  v_atext  text := nullif(btrim(coalesce(p_area_text, '')), '');
  v_quote  jsonb;
  v_area   text;
  v_no     bigint;
  v_code   text;
  v_id     uuid;
  v_ts     timestamptz;
  l        jsonb;
begin
  -- Validate customer inputs
  if char_length(v_name) < 2 or char_length(v_name) > 100 then raise exception 'badr:name_invalid'; end if;

  v_phone := regexp_replace(translate(coalesce(p_phone, ''), '٠١٢٣٤٥٦٧٨٩', '0123456789'), '[\s\-\.\(\)]', '', 'g');
  v_phone := regexp_replace(v_phone, '^(\+20|0020|20)', '0');
  if v_phone !~ '^01[0125][0-9]{8}$' then raise exception 'badr:phone_invalid'; end if;

  if char_length(v_addr) < 5 or char_length(v_addr) > 300 then raise exception 'badr:address_invalid'; end if;
  if v_notes is not null and char_length(v_notes) > 500 then raise exception 'badr:notes_invalid'; end if;
  if p_governorate_id is null then raise exception 'badr:zone_invalid'; end if;

  -- Area: pick from the list when the governorate has areas, otherwise free text.
  if exists (select 1 from public.delivery_areas where governorate_id = p_governorate_id and is_active) then
    if p_area_id is null then raise exception 'badr:area_required'; end if;
  else
    if v_atext is null or char_length(v_atext) < 2 or char_length(v_atext) > 100 then
      raise exception 'badr:area_required';
    end if;
  end if;

  -- Basic abuse protection: at most 5 orders per phone number per hour.
  -- (There is deliberately no shop-wide cap: it would let one attacker block every customer.
  -- For bot protection add Cloudflare Turnstile — see README.)
  perform pg_advisory_xact_lock(hashtext(v_phone));
  if (select count(*) from public.orders
        where phone = v_phone and status <> 'cancelled' and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'badr:rate_limited';
  end if;

  v_quote := public.quote_order(p_items, p_governorate_id, p_area_id, p_coupon);
  v_area  := coalesce(v_quote ->> 'area_name', v_atext);

  v_no   := nextval('public.order_number_seq');
  v_code := 'BDR-' || v_no::text;

  insert into public.orders (order_no, order_code, customer_name, phone, governorate_name, area_name, address, notes,
                             subtotal, discount_amount, discount_label, coupon_code, delivery_fee, total)
  values (v_no, v_code, v_name, v_phone, v_quote ->> 'governorate_name', v_area, v_addr, v_notes,
          (v_quote ->> 'subtotal')::numeric, (v_quote ->> 'discount')::numeric,
          v_quote ->> 'discount_label', v_quote ->> 'coupon_code',
          (v_quote ->> 'delivery_fee')::numeric, (v_quote ->> 'total')::numeric)
  returning id, created_at into v_id, v_ts;

  if (v_quote ->> 'offer_id') is not null then
    update public.offers set used_count = used_count + 1 where id = (v_quote ->> 'offer_id')::uuid;
  end if;

  for l in select * from jsonb_array_elements(v_quote -> 'lines') loop
    insert into public.order_items (order_id, product_id, variant_id, product_name, variant_label, unit_ar,
                                    unit_price, quantity, line_total)
    values (v_id, (l ->> 'product_id')::uuid, (l ->> 'variant_id')::uuid, l ->> 'product_name',
            l ->> 'variant_label', l ->> 'unit_ar', (l ->> 'unit_price')::numeric,
            (l ->> 'quantity')::numeric, (l ->> 'line_total')::numeric);
  end loop;

  return v_quote || jsonb_build_object(
    'order_code', v_code, 'order_no', v_no, 'created_at', v_ts,
    'customer_name', v_name, 'phone', v_phone, 'area_name', v_area,
    'address', v_addr, 'notes', v_notes);
end;
$$;

-- ---------------------------------------------------------------------
-- 10. Dashboard numbers (admins only)
-- ---------------------------------------------------------------------
create or replace function public.admin_stats()
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'badr:forbidden'; end if;
  return jsonb_build_object(
    'total_orders',     (select count(*) from public.orders),
    'pending_orders',   (select count(*) from public.orders where status = 'pending'),
    'total_sales',      (select coalesce(sum(total), 0) from public.orders where status in ('confirmed','shipped','delivered')),
    'products_count',   (select count(*) from public.products),
    'active_products',  (select count(*) from public.products where is_active),
    'zones_without_fee',(select count(*) from public.governorates where is_active and fee is null
                          and not exists (select 1 from public.delivery_areas a where a.governorate_id = governorates.id and a.is_active and a.fee is not null))
  );
end;
$$;

revoke all on function public.quote_order(jsonb, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.place_order(jsonb, text, text, uuid, uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_stats() from public, anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.quote_order(jsonb, uuid, uuid, text) to anon, authenticated;
grant execute on function public.place_order(jsonb, text, text, uuid, uuid, text, text, text, text) to anon, authenticated;
grant execute on function public.admin_stats() to authenticated;

-- ---------------------------------------------------------------------
-- 11. Image storage: public bucket "media", only admins may upload/change
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/jpeg','image/png','image/webp','image/avif','image/gif'])
on conflict (id) do update
  set public = true, file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg','image/png','image/webp','image/avif','image/gif'];

drop policy if exists media_admin_insert on storage.objects;
drop policy if exists media_admin_update on storage.objects;
drop policy if exists media_admin_delete on storage.objects;
create policy media_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.is_admin());
create policy media_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'media' and public.is_admin()) with check (bucket_id = 'media' and public.is_admin());
create policy media_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'media' and public.is_admin());
