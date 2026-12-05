-- Starlink: a monthly subscription per site, priced in US dollars.
-- The sync job (api/sync.js) turns each site's monthly dollar amount into SSP
-- with the exchange rate below and spreads it over every day of the month,
-- in the "internet" running-cost column. Sites with a Starlink amount don't
-- also get the "Internet" fixed daily cost.

-- 1. Monthly costs per site, in USD.
create table if not exists public.monthly_costs (
  site_id    text not null references public.sites (id) on delete cascade,
  cost_key   text not null check (cost_key in ('starlink')),
  amount_usd numeric(12, 2) not null default 0 check (amount_usd >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  primary key (site_id, cost_key)
);
alter table public.monthly_costs enable row level security;
drop policy if exists "monthly costs: read" on public.monthly_costs;
drop policy if exists "monthly costs: admin writes" on public.monthly_costs;
create policy "monthly costs: read" on public.monthly_costs
  for select to authenticated using (public.my_role() is not null);
create policy "monthly costs: admin writes" on public.monthly_costs
  for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
revoke all on public.monthly_costs from anon;
grant select, insert, update, delete on public.monthly_costs to authenticated;

-- 2. Business settings (for now: SSP per 1 US dollar).
create table if not exists public.settings (
  key        text primary key check (key in ('usd_rate')),
  value      numeric not null check (value > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
alter table public.settings enable row level security;
drop policy if exists "settings: read" on public.settings;
drop policy if exists "settings: admin writes" on public.settings;
create policy "settings: read" on public.settings
  for select to authenticated using (public.my_role() is not null);
create policy "settings: admin writes" on public.settings
  for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
revoke all on public.settings from anon;
grant select, insert, update, delete on public.settings to authenticated;

-- 3. Starting values (December 2026): $100 = 800,000 SSP.
insert into public.settings (key, value) values ('usd_rate', 8000) on conflict (key) do nothing;

-- Home Office $150, Main Office $50, Lologo One $50, Jebel Iraq $100 shared
-- equally by HQ and the Sub-Office. Change them later on the Automation screen.
insert into public.monthly_costs (site_id, cost_key, amount_usd)
select s.id, 'starlink', v.usd
from (values
  ('cea86aa3-a24b-4c8d-800e-6cc8f9071712', 150),  -- Home Office
  ('925f6983-a419-43e2-a060-3dda25095af5',  50),  -- Main Office
  ('b0cb9ddb-e57e-4039-8e66-d2c3e1463947',  50),  -- Hotzonex Lologo one
  ('a2398204-56d3-4ed5-8f04-213bda7f8e42',  50),  -- HQ
  ('6a22eba3-48a1-45b7-bf20-c5cac7027451',  50)   -- Jebel-Iraq sub-office
) as v (site_id, usd)
join public.sites s on s.id = v.site_id
on conflict (site_id, cost_key) do nothing;
