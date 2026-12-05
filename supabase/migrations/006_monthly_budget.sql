-- Monthly budget: the features from the "Hotzonex Expense Tracker" workbook.
--   * Each site belongs to an area: Gorom (Home Office, Main Office, Lologo One)
--     or Jebel Iraq (HQ, Sub-Office). Profit is shown per area and for both.
--   * Monthly expenses (food stuff, school fees, Christmas, salaries, rent ...)
--     charged to Gorom, Jebel Iraq, Shared (split between the two areas) or
--     Household (the family at home: not a business cost, taken off after profit).
--   * Budget settings: food stuff per month and the Gorom share of it, school
--     fees per term and terms per year, and how Shared costs are split.
-- Safe to run more than once. Run in Supabase → SQL Editor.

-- 1. Areas.
alter table public.sites add column if not exists area text;
alter table public.sites drop constraint if exists sites_area_check;
alter table public.sites add constraint sites_area_check check (area in ('gorom', 'jebel_iraq'));

update public.sites set area = 'gorom'
 where area is null and id in ('cea86aa3-a24b-4c8d-800e-6cc8f9071712',  -- Home Office
                               '925f6983-a419-43e2-a060-3dda25095af5',  -- Main Office
                               'b0cb9ddb-e57e-4039-8e66-d2c3e1463947'); -- Hotzonex Lologo one
update public.sites set area = 'jebel_iraq'
 where area is null and id in ('a2398204-56d3-4ed5-8f04-213bda7f8e42',  -- HQ
                               '6a22eba3-48a1-45b7-bf20-c5cac7027451'); -- Jebel-Iraq sub-office

-- Only the admin changes a site's area (the sync never touches this column).
drop policy if exists "sites: admin sets area" on public.sites;
create policy "sites: admin sets area" on public.sites
  for update to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
grant update (area) on public.sites to authenticated;

-- 2. Budget settings live in the settings table next to the USD rate.
--    Shares are percentages (0–100).
alter table public.settings drop constraint if exists settings_key_check;
alter table public.settings drop constraint if exists settings_value_check;
alter table public.settings add constraint settings_key_check check (key in (
  'usd_rate', 'food_monthly', 'food_gorom_share', 'school_fees_term', 'school_terms', 'shared_gorom_share'));
alter table public.settings add constraint settings_value_check check (value >= 0);

insert into public.settings (key, value) values
  ('food_monthly',       800000),  -- food stuff for Gorom and Juba, per month
  ('food_gorom_share',       50),  -- % of it charged to the Gorom site; the rest is Household
  ('school_fees_term',   800000),  -- per term
  ('school_terms',            3),  -- terms per year; set aside fees × terms ÷ 12 each month
  ('shared_gorom_share',     50)   -- % of Shared costs charged to Gorom; the rest to Jebel Iraq
on conflict (key) do nothing;

-- 3. Monthly expenses.
create table if not exists public.monthly_expenses (
  id          bigint generated always as identity primary key,
  year        integer not null check (year between 2000 and 2100),
  month       integer not null check (month between 1 and 12),
  category    text not null,
  description text not null default '',
  charged_to  text not null check (charged_to in ('gorom', 'jebel_iraq', 'shared', 'household')),
  amount      numeric(14, 0) not null check (amount >= 0),
  paid_on     date,
  notes       text,
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid()
);
create index if not exists monthly_expenses_period on public.monthly_expenses (year, month);

alter table public.monthly_expenses enable row level security;
drop policy if exists "monthly expenses: read" on public.monthly_expenses;
drop policy if exists "monthly expenses: add" on public.monthly_expenses;
drop policy if exists "monthly expenses: change" on public.monthly_expenses;
drop policy if exists "monthly expenses: delete" on public.monthly_expenses;
-- Household costs are family business: site staff don't see any of it.
create policy "monthly expenses: read" on public.monthly_expenses
  for select to authenticated using (public.my_role() in ('admin', 'manager', 'viewer'));
create policy "monthly expenses: add" on public.monthly_expenses
  for insert to authenticated with check (public.my_role() in ('admin', 'manager'));
create policy "monthly expenses: change" on public.monthly_expenses
  for update to authenticated using (public.my_role() in ('admin', 'manager')) with check (public.my_role() in ('admin', 'manager'));
create policy "monthly expenses: delete" on public.monthly_expenses
  for delete to authenticated using (public.my_role() = 'admin');
revoke all on public.monthly_expenses from anon;
grant select, insert, update, delete on public.monthly_expenses to authenticated;
grant usage, select on all sequences in schema public to authenticated;
