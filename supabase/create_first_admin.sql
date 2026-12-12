-- =====================================================================
-- Make yourself the store OWNER (full access to everything).
--
-- STEP 1 (in the Supabase website, not here):
--   Authentication -> Users -> "Add user" -> "Create new user"
--   Enter YOUR email + a long, unique password. Tick "Auto Confirm User".
--
-- STEP 2: replace the email below with the SAME email, then Run.
--
-- Works before AND after the ERP migrations (supabase/migrations/*).
-- Other people (managers, employees) are added later from the dashboard, never from here.
-- =====================================================================

do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'admins' and column_name = 'role') then
    insert into public.admins (user_id, role, full_name)
    select id, 'owner', 'المالك' from auth.users where email = 'your-email@example.com'
    on conflict (user_id) do update set role = 'owner', is_active = true;
  else
    insert into public.admins (user_id)
    select id from auth.users where email = 'your-email@example.com'
    on conflict do nothing;
  end if;
end $$;

-- Check: should return one row with your email.
select u.email, a.created_at
from public.admins a join auth.users u on u.id = a.user_id;
