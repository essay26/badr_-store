-- =====================================================================
-- BADR store — starting data. Run AFTER schema.sql (Supabase -> SQL Editor).
-- Only the products and prices you gave me. No descriptions, certifications
-- or health claims were invented — add your own from the admin dashboard.
-- Safe to re-run: it will not create duplicates.
-- =====================================================================

insert into public.settings (id) values (1) on conflict (id) do nothing;

-- Categories (the two groups from your price list)
insert into public.categories (slug, name_ar, sort_order) values
  ('olive-oil',     'زيت الزيتون',          1),
  ('natural-other', 'منتجات طبيعية أخرى',   2)
on conflict (slug) do nothing;

-- Products
insert into public.products (slug, name_ar, category_id, is_featured, sort_order)
select v.slug, v.name_ar, c.id, true, v.sort_order
from (values
  ('olive-oil',        'زيت زيتون',  'olive-oil',     1),
  ('thyme',            'زعتر',        'natural-other', 2),
  ('wild-hanzal',      'حنظل بري',   'natural-other', 3),
  ('sinai-ajwa-dates', 'عجوة سيناوي', 'natural-other', 4)
) as v(slug, name_ar, cat, sort_order)
join public.categories c on c.slug = v.cat
on conflict (slug) do nothing;

-- Variants / prices (EGP). Inserted only if the product has no variants yet.
insert into public.product_variants (product_id, label_ar, price, unit_ar, min_quantity, quantity_step, sort_order)
select p.id, v.label, v.price, v.unit, v.minq, 1, v.sort_order
from (values
  ('olive-oil',        '1 لتر',                380, null,  1, 1),
  ('olive-oil',        '500 مل',               200, null,  1, 2),
  ('olive-oil',        '250 مل',               100, null,  1, 3),
  ('olive-oil',        'جملة - بالكيلو',       330, 'كجم', 5, 4),
  ('thyme',            'الثمن',                 35, null,  1, 1),
  ('thyme',            'الربع',                 70, null,  1, 2),
  ('wild-hanzal',      null,                    10, null,  1, 1),
  ('sinai-ajwa-dates', '450 جرام',             120, null,  1, 1)
) as v(slug, label, price, unit, minq, sort_order)
join public.products p on p.slug = v.slug
where not exists (select 1 from public.product_variants x where x.product_id = p.id);

-- Governorates (names only — delivery fees are left EMPTY on purpose).
-- Set the fees in Dashboard -> Delivery. Customers see "fee confirmed on WhatsApp" until you do.
insert into public.governorates (name_ar, sort_order) values
  ('القاهرة',1),('الجيزة',2),('الإسكندرية',3),('القليوبية',4),('الشرقية',5),('الدقهلية',6),
  ('الغربية',7),('المنوفية',8),('البحيرة',9),('كفر الشيخ',10),('دمياط',11),('بورسعيد',12),
  ('الإسماعيلية',13),('السويس',14),('شمال سيناء',15),('جنوب سيناء',16),('الفيوم',17),
  ('بني سويف',18),('المنيا',19),('أسيوط',20),('سوهاج',21),('قنا',22),('الأقصر',23),
  ('أسوان',24),('البحر الأحمر',25),('الوادي الجديد',26),('مطروح',27)
on conflict (name_ar) do nothing;

-- Homepage sections (order = sort_order). Edit/hide/reorder them from Dashboard -> Homepage.
insert into public.home_sections (type, title, subtitle, body, button_text, button_url, items, sort_order)
select * from (values
  ('hero', 'بدر... جودة الطبيعة في كل قطرة', 'منتجات طبيعية مختارة بعناية لتصل إليك بأفضل جودة.', null,
     'تسوّق الآن', '/products', '[]'::jsonb, 10),
  ('featured_products', 'منتجاتنا المميزة', null, null, 'عرض كل المنتجات', '/products', '[]'::jsonb, 20),
  ('banners', null, null, null, null, null, '[]'::jsonb, 30),
  ('features', 'لماذا بدر؟', null, null, null, null,
     '[{"title":"منتجات طبيعية مختارة بعناية","text":"نختار منتجاتنا بعناية لتصل إليك بأفضل جودة."},
       {"title":"أحجام تناسب احتياجك","text":"زيت الزيتون متوفر بعبوات 250 مل و500 مل ولتر."},
       {"title":"أسعار خاصة للجملة","text":"اطلب زيت الزيتون بالكيلو بسعر مخصص للكميات الكبيرة."},
       {"title":"اطلب بسهولة عبر واتساب","text":"أضف منتجاتك إلى السلة وأرسل طلبك مباشرة على واتساب."}]'::jsonb, 40),
  ('about', 'عن بدر', null, 'بدر علامة تجارية مصرية لزيت الزيتون والمنتجات الطبيعية.', null, null, '[]'::jsonb, 50),
  ('testimonials', 'آراء عملائنا', null, null, null, null, '[]'::jsonb, 60),
  ('contact', 'تواصل معنا', null, null, null, null, '[]'::jsonb, 70)
) as s(type, title, subtitle, body, button_text, button_url, items, sort_order)
where not exists (select 1 from public.home_sections);
