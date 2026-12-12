-- =====================================================================
-- BADR  |  BACKUP  (run this BEFORE every database change)
--
-- What it does: copies every table of your store (products, prices, orders,
-- customers ... everything in the "public" area) into a NEW private area
-- named  backup_YYYYMMDD_HHMM  (Cairo time). Nothing is changed or deleted.
-- It is safe to run as many times as you like; each run makes a new copy.
--
-- How: Supabase -> SQL Editor -> New query -> paste this whole file -> Run.
-- At the bottom you will see a table with the number of rows copied.
--
-- IMPORTANT: this copy lives inside the SAME Supabase project. It protects you
-- from a bad change, but NOT from a deleted/paused project. So ALSO download
-- the CSV files (see BACKUP_GUIDE.md) and keep them on your computer.
-- =====================================================================

do $$
declare
  s text := 'backup_' || to_char(now() at time zone 'Africa/Cairo', 'YYYYMMDD_HH24MI');
  r record;
begin
  if exists (select 1 from information_schema.schemata where schema_name = s) then
    raise exception 'A backup named % already exists (made in this same minute). Wait one minute and run again.', s;
  end if;

  execute format('create schema %I', s);

  for r in select tablename from pg_tables where schemaname = 'public' order by tablename loop
    execute format('create table %I.%I as table public.%I', s, r.tablename, r.tablename);
  end loop;

  -- The admin list lives in public.admins, so it is saved too.
  -- Nobody coming from the website can read this area.
  execute format('revoke all on schema %I from public, anon, authenticated', s);
  execute format('revoke all on all tables in schema %I from public, anon, authenticated', s);

  raise notice 'Backup created: %', s;
end $$;

-- Proof: how many rows were saved in the newest backup, table by table.
select table_name as saved_table,
       (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text::bigint as rows_saved
from information_schema.tables
where table_schema = (select schema_name from information_schema.schemata where schema_name like 'backup\_%' order by schema_name desc limit 1)
order by table_name;
