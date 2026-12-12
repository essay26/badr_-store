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
