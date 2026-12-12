-- =====================================================================
-- BADR ERP | Check that everything was installed (read-only, changes nothing)
-- Paste in Supabase -> SQL Editor -> Run, then send me a screenshot of the result.
-- =====================================================================
select 'owners' as item, count(*)::text as value from public.admins where role = 'owner' and is_active
union all select 'permissions defined', count(*)::text from public.permission_catalog
union all select 'sellable sizes with an inventory row', count(*)::text from public.inventory
union all select 'sizes with stock tracking ON (starts at 0 until you enter opening stock)', count(*)::text from public.inventory where track_stock
union all select 'customers created from your existing orders', count(*)::text from public.customers
union all select 'orders', count(*)::text from public.orders
union all select 'orders not linked to a customer (should be 0)', count(*)::text from public.orders where customer_id is null
union all select 'old confirmed/shipped/delivered orders marked legacy', count(*)::text from public.orders where stock_state = 'legacy'
union all select 'products', count(*)::text from public.products
union all select 'latest backup', coalesce(max(schema_name), 'NONE') from information_schema.schemata where schema_name like 'backup\_%'
union all select 'tables without row-level security (should be 0)',
  count(*)::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
