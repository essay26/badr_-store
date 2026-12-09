-- =====================================================================
-- Make yourself the store administrator.
--
-- STEP 1 (in the Supabase website, not here):
--   Authentication -> Users -> "Add user" -> "Create new user"
--   Enter YOUR email + a long, unique password. Tick "Auto Confirm User".
--
-- STEP 2: replace the email below with the SAME email, then Run.
-- =====================================================================

insert into public.admins (user_id)
select id from auth.users where email = 'your-email@example.com'
on conflict do nothing;

-- Check: should return one row with your email.
select u.email, a.created_at
from public.admins a join auth.users u on u.id = a.user_id;
