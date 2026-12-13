-- =====================================================================
-- Thalawaththage Products Management System - database for Neon (Postgres + Neon Auth + Data API)
--
--  1. Neon Auth and the Data API must be ON for the branch (SETUP.md steps 1-2)
--  2. Edit your email on the line marked  <<< EDIT  (already set to the owner's email)
--  3. Neon > SQL Editor > paste this whole file > Run
--  Safe to run again: it does not delete data or overwrite your settings.
-- =====================================================================

-- ---------- owner ----------
create table if not exists public.app_owner (email text primary key);
insert into public.app_owner (email) values ('hi.hellographic@gmail.com')   -- <<< EDIT: your email
  on conflict do nothing;

-- who am I (a wrapper so column defaults work for logged-in users without direct access to the auth schema)
create or replace function public.current_uid() returns uuid language sql stable security definer set search_path = public as $$ select auth.uid() $$;

-- ---------- master data ----------
create table if not exists public.settings (id int primary key default 1 check (id = 1), data jsonb not null default '{}');
create table if not exists public.commission_rules (
  effective_from date primary key, data jsonb not null, note text not null default '');
create table if not exists public.areas (
  id uuid primary key default gen_random_uuid(), name text not null unique, active boolean not null default true);
create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(), code text not null default '' ,
  name text not null, phone text not null default '', area_id uuid references public.areas on delete set null,
  engagement text not null default 'commission' check (engagement in ('full_time','part_time','commission')),
  base_salary numeric check (base_salary >= 0),               -- empty = default for the engagement type
  monthly_target numeric not null default 0 check (monthly_target >= 0),
  start_date date, end_date date, active boolean not null default true, notes text not null default '');
create table if not exists public.agent_targets (
  agent_id uuid not null references public.agents on delete cascade, month date not null,
  target numeric not null check (target >= 0), primary key (agent_id, month));
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(), code text not null unique, name text not null, pack text not null default '',
  wholesale_price numeric not null default 0 check (wholesale_price >= 0),
  retail_price numeric not null default 0 check (retail_price >= 0),
  price_breaks jsonb not null default '[]',                   -- [{"qty":50,"price":240}]
  reorder_level numeric not null default 0, active boolean not null default true, notes text not null default '');
create table if not exists public.product_costs (
  product_id uuid primary key references public.products on delete cascade,
  unit_cost numeric not null default 0 check (unit_cost >= 0));
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(), code text not null default '', name text not null,
  contact text not null default '', phone text not null default '', address text not null default '',
  area_id uuid references public.areas on delete set null, agent_id uuid references public.agents,
  ctype text not null default 'Grocery', credit_limit numeric not null default 0, terms_days int not null default 0,
  status text not null default 'Active', notes text not null default '');

-- ---------- staff logins and permissions ----------
create table if not exists public.profiles (
  id uuid primary key, email text not null, name text not null default '',
  role text not null default 'pending' check (role in ('admin','manager','accounts','store','agent','pending')),
  active boolean not null default true, agent_id uuid references public.agents on delete set null,
  created_at timestamptz not null default now());
create table if not exists public.role_perms (
  role text not null, area text not null, level text not null check (level in ('none','view','edit','full')),
  primary key (role, area));

-- ---------- transactions ----------
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(), no text not null default '', date date not null,
  agent_id uuid references public.agents, customer_id uuid not null references public.customers,
  delivery_cost numeric check (delivery_cost >= 0),           -- empty = delivery rate from the rules
  tax_rate numeric not null default 0 check (tax_rate >= 0), notes text not null default '',
  created_by uuid default public.current_uid(), created_at timestamptz not null default now());
create table if not exists public.invoice_lines (
  id uuid primary key default gen_random_uuid(), invoice_id uuid not null references public.invoices on delete cascade,
  product_id uuid not null references public.products, qty numeric not null check (qty > 0),
  unit_price numeric not null check (unit_price >= 0), discount numeric not null default 0 check (discount >= 0),
  check (discount <= qty * unit_price));
create table if not exists public.line_costs (
  line_id uuid primary key references public.invoice_lines on delete cascade, unit_cost numeric not null);
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(), invoice_id uuid not null references public.invoices on delete cascade,
  date date not null, amount numeric not null check (amount <> 0), method text not null default 'Cash',
  collected_by text not null default 'agent' check (collected_by in ('agent','driver','office')),
  note text not null default '', created_by uuid default public.current_uid(), created_at timestamptz not null default now());
create table if not exists public.day_closings (
  date date not null, agent_id uuid not null references public.agents on delete cascade,
  cash_handed numeric not null default 0, note text not null default '', primary key (date, agent_id));
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(), no text not null default '', date date not null,
  customer_id uuid not null references public.customers, agent_id uuid references public.agents,
  items jsonb not null default '[]', required_date date,
  status text not null default 'New' check (status in ('New','Confirmed','Preparing','Dispatched','Delivered','Cancelled','Returned')),
  delivery_date date, method text not null default '', tracking text not null default '',
  invoice_id uuid, notes text not null default '');
create table if not exists public.stock_moves (
  id uuid primary key default gen_random_uuid(), date date not null, batch text not null default '',
  product_id uuid not null references public.products, mtype text not null
    check (mtype in ('Production receipt','Purchase receipt','Sale issue','Return in','Damage','Adjustment')),
  qty_in numeric not null default 0 check (qty_in >= 0), qty_out numeric not null default 0 check (qty_out >= 0),
  unit_cost numeric not null default 0, expiry date, location text not null default '', notes text not null default '',
  line_id uuid references public.invoice_lines on delete cascade);
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(), no text not null default '', date date not null, category text not null,
  description text not null default '', area_id uuid references public.areas on delete set null,
  paid_to text not null default '', amount numeric not null check (amount > 0), method text not null default 'Cash',
  reference text not null default '', notes text not null default '');
create table if not exists public.months (
  month date primary key, status text not null default 'closed' check (status in ('closed','paid')),
  statement jsonb not null, closed_at timestamptz not null default now(), closed_by text not null default '', paid_on date);
create table if not exists public.settled (
  item_key text primary key, month date not null references public.months on delete cascade,
  invoice_id uuid not null, frac numeric not null);
create table if not exists public.counters (kind text primary key, n int not null default 0);
create table if not exists public.changes (name text primary key, v bigint not null default 0);

create index if not exists inv_date_i on public.invoices (date);
create index if not exists lines_inv_i on public.invoice_lines (invoice_id);
create index if not exists pay_inv_i on public.payments (invoice_id);
create index if not exists pay_date_i on public.payments (date);

-- ---------- who am I, what may I do ----------
create or replace function public.app_role() returns text language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() and active and role <> 'pending' $$;
create or replace function public.my_agent() returns uuid language sql stable security definer set search_path = public as
$$ select agent_id from profiles where id = auth.uid() and active $$;
create or replace function public.perm(p_area text, p_act text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when app_role() is null then false when app_role() = 'admin' then true else coalesce((
    select case p_act when 'r' then level in ('view','edit','full') when 'w' then level in ('edit','full') else level = 'full' end
    from role_perms where role = app_role() and area = p_area), false) end $$;
-- sales agents only ever see their own rows
create or replace function public.mine(p_agent uuid) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(app_role() <> 'agent' or p_agent = my_agent(), false) $$;

create or replace function public.set_role_perm(p_role text, p_area text, p_level text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if app_role() is distinct from 'admin' then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_role not in ('manager','accounts','store','agent') then raise exception 'That role cannot be changed'; end if;
  insert into role_perms values (p_role, p_area, p_level)
    on conflict (role, area) do update set level = excluded.level;
end $$;

-- A profile is created the first time someone signs in (the app calls ensure_profile).
-- Only the owner email, once its address is verified by Neon Auth, becomes administrator; everyone else waits as "pending".
create or replace function public.ensure_profile() returns void language plpgsql security definer set search_path = public as $$
declare u record;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  select id, coalesce(email,'') as email, coalesce(name,'') as name, coalesce("emailVerified", false) as ok into u from neon_auth."user" where id = auth.uid();
  if not found then return; end if;
  insert into profiles (id, email, name, role) values (u.id, u.email, u.name,
    case when u.ok and exists (select 1 from app_owner where lower(email) = lower(u.email)) then 'admin' else 'pending' end)
  on conflict (id) do nothing;
end $$;
-- accounts created before this file was run
insert into public.profiles (id, email, name, role)
  select u.id, coalesce(u.email,''), coalesce(u.name,''),
    case when coalesce(u."emailVerified", false) and exists (select 1 from public.app_owner o where lower(o.email) = lower(u.email)) then 'admin' else 'pending' end
  from neon_auth."user" u on conflict (id) do nothing;

create or replace function public.guard_profile() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;           -- SQL editor
  if (new.role, new.active, new.agent_id, new.email) is distinct from (old.role, old.active, old.agent_id, old.email) then
    if app_role() is distinct from 'admin' then raise exception 'Not allowed' using errcode = '42501'; end if;
    if new.id = auth.uid() and (new.role <> 'admin' or not new.active) then raise exception 'You cannot remove your own administrator access'; end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_profile on public.profiles;
create trigger guard_profile before update on public.profiles for each row execute function public.guard_profile();

-- ---------- numbering ----------
create or replace function public.restoring() returns boolean language sql stable as
$$ select coalesce(current_setting('app.restoring', true), '') = '1' $$;
create or replace function public.assign_no() returns trigger language plpgsql security definer set search_path = public as $$
declare v int; pre text; col text := tg_argv[1];
begin
  if restoring() then return new; end if;
  if coalesce(to_jsonb(new) ->> col, '') <> '' then return new; end if;
  insert into counters values (tg_argv[0], 1) on conflict (kind) do update set n = counters.n + 1 returning n into v;
  select coalesce(data -> 'prefixes' ->> tg_argv[0], upper(tg_argv[0]) || '-') into pre from settings where id = 1;
  pre := coalesce(pre, upper(tg_argv[0]) || '-') || lpad(v::text, 4, '0');
  return jsonb_populate_record(new, jsonb_build_object(col, pre));
end $$;
do $$ declare r record; begin
  for r in select * from (values ('invoices','inv','no'), ('orders','ord','no'), ('expenses','exp','no'),
                                 ('agents','ag','code'), ('customers','cust','code')) t(tbl, kind, col) loop
    execute format('drop trigger if exists assign_no on public.%I', r.tbl);
    execute format('create trigger assign_no before insert on public.%I for each row execute function public.assign_no(%L, %L)', r.tbl, r.kind, r.col);
  end loop;
end $$;

-- ---------- closed months are locked ----------
create or replace function public.is_closed(p date) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from months where month = date_trunc('month', p)::date) $$;
create or replace function public.lock_check() returns trigger language plpgsql security definer set search_path = public as $$
declare o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
        n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
        inv uuid; d date;
begin
  if restoring() then return coalesce(new, old); end if;
  if tg_table_name in ('payments','expenses') then
    if is_closed((o ->> 'date')::date) or is_closed((n ->> 'date')::date) then
      raise exception 'That month is closed. Reopen it on the Commissions page, or use a date in an open month.'; end if;
    return coalesce(new, old);
  end if;
  if tg_table_name = 'invoices' then inv := coalesce(o ->> 'id', n ->> 'id')::uuid;
  else inv := coalesce(o ->> 'invoice_id', n ->> 'invoice_id')::uuid; end if;
  select date into d from invoices where id = inv;
  if tg_table_name = 'invoices' then
    if is_closed((o ->> 'date')::date) or is_closed((n ->> 'date')::date) or exists (select 1 from settled where invoice_id = inv) then
      raise exception 'This invoice belongs to a closed month and cannot be changed.'; end if;
  elsif d is not null and (is_closed(d) or exists (select 1 from settled where invoice_id = inv)) then
    raise exception 'This invoice belongs to a closed month and cannot be changed.';
  end if;
  return coalesce(new, old);
end $$;
do $$ declare t text; begin
  foreach t in array array['invoices','invoice_lines','payments','expenses'] loop
    execute format('drop trigger if exists lock_check on public.%I', t);
    execute format('create trigger lock_check before insert or update or delete on public.%I for each row execute function public.lock_check()', t);
  end loop;
end $$;

-- ---------- a sale remembers the cost of that day and takes the stock out ----------
create or replace function public.line_after() returns trigger language plpgsql security definer set search_path = public as $$
declare c numeric; d date; no_ text;
begin
  if restoring() then return new; end if;
  if tg_op = 'INSERT' or new.product_id <> old.product_id then
    select coalesce((select unit_cost from product_costs where product_id = new.product_id), 0) into c;
    insert into line_costs values (new.id, c) on conflict (line_id) do update set unit_cost = excluded.unit_cost;
  else select unit_cost into c from line_costs where line_id = new.id; end if;
  select date, no into d, no_ from invoices where id = new.invoice_id;
  delete from stock_moves where line_id = new.id;
  insert into stock_moves (date, product_id, mtype, qty_out, unit_cost, notes, line_id)
    values (d, new.product_id, 'Sale issue', new.qty, coalesce(c, 0), no_, new.id);
  return new;
end $$;
drop trigger if exists line_after on public.invoice_lines;
create trigger line_after after insert or update on public.invoice_lines for each row execute function public.line_after();

-- save an invoice, its lines and the money collected with it, all or nothing
create or replace function public.save_invoice(p jsonb) returns uuid language plpgsql security invoker set search_path = public as $$
declare v uuid := nullif(p ->> 'id', '')::uuid; l jsonb; lid uuid; keep uuid[] := '{}';
begin
  if jsonb_array_length(coalesce(p -> 'lines', '[]')) = 0 then raise exception 'Add at least one product'; end if;
  if v is null then
    insert into invoices (date, agent_id, customer_id, delivery_cost, tax_rate, notes)
    values ((p ->> 'date')::date, nullif(p ->> 'agent_id','')::uuid, (p ->> 'customer_id')::uuid,
      nullif(p ->> 'delivery_cost','')::numeric, coalesce(nullif(p ->> 'tax_rate','')::numeric, 0), coalesce(p ->> 'notes',''))
    returning id into v;
  else
    update invoices set date = (p ->> 'date')::date, agent_id = nullif(p ->> 'agent_id','')::uuid,
      customer_id = (p ->> 'customer_id')::uuid, delivery_cost = nullif(p ->> 'delivery_cost','')::numeric,
      tax_rate = coalesce(nullif(p ->> 'tax_rate','')::numeric, 0), notes = coalesce(p ->> 'notes','') where id = v;
    if not found then raise exception 'You do not have permission to change this invoice' using errcode = '42501'; end if;
  end if;
  for l in select * from jsonb_array_elements(p -> 'lines') loop
    lid := nullif(l ->> 'id','')::uuid;
    if lid is null then
      insert into invoice_lines (invoice_id, product_id, qty, unit_price, discount)
      values (v, (l ->> 'product_id')::uuid, (l ->> 'qty')::numeric, (l ->> 'unit_price')::numeric, coalesce(nullif(l ->> 'discount','')::numeric, 0))
      returning id into lid;
    else
      update invoice_lines set product_id = (l ->> 'product_id')::uuid, qty = (l ->> 'qty')::numeric,
        unit_price = (l ->> 'unit_price')::numeric, discount = coalesce(nullif(l ->> 'discount','')::numeric, 0)
      where id = lid and invoice_id = v;
    end if;
    keep := keep || lid;
  end loop;
  delete from invoice_lines where invoice_id = v and not (id = any (keep));
  if coalesce(nullif(p ->> 'paid','')::numeric, 0) <> 0 then
    insert into payments (invoice_id, date, amount, method, collected_by)
    values (v, (p ->> 'date')::date, (p ->> 'paid')::numeric, coalesce(p ->> 'method','Cash'), coalesce(p ->> 'collected_by','agent'));
  end if;
  return v;
end $$;

-- stock quantities only (no costs), for everyone who sells or keeps stock
create or replace function public.stock_levels() returns table (product_id uuid, qty numeric)
language sql stable security definer set search_path = public as $$
  select product_id, sum(qty_in - qty_out) from stock_moves where app_role() is not null group by product_id $$;

-- cost that was missing when the sale was entered: copy today's product cost into open months
create or replace function public.apply_missing_costs() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not perm('costs','w') then raise exception 'Not allowed' using errcode = '42501'; end if;
  update line_costs c set unit_cost = pc.unit_cost
    from invoice_lines l join invoices i on i.id = l.invoice_id join product_costs pc on pc.product_id = l.product_id
   where c.line_id = l.id and c.unit_cost = 0 and pc.unit_cost > 0 and not is_closed(i.date)
     and not exists (select 1 from settled s where s.invoice_id = i.id);
  get diagnostics n = row_count; return n;
end $$;

-- =====================================================================
--  COMMISSION AND PROFIT CALCULATION
-- =====================================================================
create or replace function public.rules_for(p date) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(
    (select data from commission_rules where effective_from <= p order by effective_from desc limit 1),
    (select data from commission_rules order by effective_from limit 1), '{}'::jsonb) $$;

-- one row per sale line with its share of delivery cost
create or replace view public.v_lines as
  select i.id invoice_id, i.date, i.agent_id, i.tax_rate, l.id line_id, l.product_id, l.qty,
         l.qty * l.unit_price - l.discount as net,
         l.qty * coalesce(c.unit_cost, 0) as cost,
         coalesce(c.unit_cost, 0) = 0 as no_cost,
         case when i.delivery_cost is null
              then (l.qty * l.unit_price - l.discount) * coalesce((rules_for(date_trunc('month', i.date)::date) ->> 'delivery_rate')::numeric, 0) / 100
              else i.delivery_cost * coalesce((l.qty * l.unit_price - l.discount) / nullif(sum(l.qty * l.unit_price - l.discount) over (partition by i.id), 0),
                                              1.0 / count(*) over (partition by i.id))
         end as delivery
    from invoices i join invoice_lines l on l.invoice_id = i.id left join line_costs c on c.line_id = l.id;

create or replace function public.compute_month(p_month date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m date := date_trunc('month', p_month)::date;
  m_end date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  r jsonb := rules_for(date_trunc('month', p_month)::date);
  basis text; by_inv boolean; per_pay boolean;
  j_items jsonb; j_agents jsonb; j_comm numeric; j_bonus numeric; j_sal numeric; paid_sales numeric; paid_profit numeric;
  c_sales numeric; c_cogs numeric; c_deliv numeric; c_exp numeric; c_coll numeric; c_nocost int; contrib numeric;
  mgr_sal numeric; mgr_rate numeric; mgr_base numeric; mgr_share numeric; mgr_basis text;
begin
  basis := coalesce(r ->> 'agent_basis', 'profit');
  by_inv := coalesce(r ->> 'month_by', 'paid') = 'invoice';
  per_pay := coalesce(r ->> 'eligibility', 'paid') = 'collected';
  mgr_basis := coalesce(r ->> 'manager_basis', 'after_agent');

  -- which invoices (or payments) earn commission in this month
  with inv as (
    select invoice_id, min(date) date, sum(net) net, sum(net) * (1 + max(tax_rate) / 100) due from v_lines group by invoice_id),
  cum as (
    select p.id, p.invoice_id, p.date, p.amount, sum(p.amount) over (partition by p.invoice_id order by p.date, p.created_at, p.id) running
      from payments p),
  full_paid as (
    select i.invoice_id, min(c.date) paid_date from inv i join cum c on c.invoice_id = i.invoice_id and c.running >= i.due - 0.005
     where (select sum(amount) from payments p where p.invoice_id = i.invoice_id) >= i.due - 0.005
     group by i.invoice_id),
  cand as (
    select 'I:' || i.invoice_id as key, i.invoice_id, date_trunc('month', case when by_inv then i.date else f.paid_date end)::date qm,
           1 - coalesce((select sum(frac) from settled s where s.invoice_id = i.invoice_id), 0) as frac
      from inv i join full_paid f on f.invoice_id = i.invoice_id where not per_pay and i.net > 0
    union all
    select 'P:' || c.id, i.invoice_id, date_trunc('month', case when by_inv then i.date else c.date end)::date,
           round(c.amount / i.due, 8)
      from inv i join cum c on c.invoice_id = i.invoice_id
     where per_pay and i.due > 0 and not exists (select 1 from settled s where s.item_key = 'I:' || i.invoice_id)),
  elig as (
    select * from cand c where c.frac <> 0 and not exists (select 1 from settled s where s.item_key = c.key)
       and (c.qm = m or (c.qm < m and exists (select 1 from months x where x.month = c.qm))))
  select coalesce(jsonb_agg(jsonb_build_object('key', e.key, 'invoice_id', e.invoice_id, 'no', i.no, 'date', i.date,
           'agent_id', i.agent_id, 'frac', e.frac, 'net', round(t.net * e.frac, 2), 'profit', round(t.profit * e.frac, 2)) order by i.date, i.no), '[]')
    into j_items
    from elig e join invoices i on i.id = e.invoice_id
    join (select invoice_id, sum(net) net, sum(net - cost - delivery) profit from v_lines group by invoice_id) t on t.invoice_id = e.invoice_id;

  with it as (select (x ->> 'invoice_id')::uuid invoice_id, (x ->> 'frac')::numeric frac from jsonb_array_elements(j_items) x),
  agg as (
    select l.agent_id,
      sum(l.net * it.frac) sales, sum((l.net - l.cost - l.delivery) * it.frac) profit,
      sum(case basis when 'profit' then (l.net - l.cost - l.delivery) * it.frac * k.rate / 100
                     when 'sales' then l.net * it.frac * k.rate / 100
                     else l.qty * it.frac * k.rate end) comm
      from it join v_lines l on l.invoice_id = it.invoice_id
      cross join lateral (select coalesce((r -> 'product_rates' ->> l.product_id::text)::numeric,
                                          (r -> 'agent_rates' ->> l.agent_id::text)::numeric,
                                          (r ->> 'agent_rate')::numeric, 0) rate) k
     group by l.agent_id),
  base as (
    select a.id, a.code, a.name, a.engagement,
      coalesce(g.sales, 0) sales, coalesce(g.profit, 0) profit, greatest(coalesce(g.comm, 0), 0) comm,
      coalesce((select target from agent_targets t where t.agent_id = a.id and t.month = m), a.monthly_target) target,
      case when (a.start_date is null or a.start_date <= m_end) and (a.end_date is null or a.end_date >= m) and (a.active or a.end_date is not null)
           then coalesce(a.base_salary, case a.engagement when 'full_time' then (r ->> 'full_salary')::numeric
                                                          when 'part_time' then (r ->> 'part_salary')::numeric else 0 end, 0)
           else 0 end salary,
      ((a.start_date is null or a.start_date <= m_end) and (a.end_date is null or a.end_date >= m) and a.active) works
      from agents a left join agg g on g.agent_id = a.id),
  tier as (
    select b.*, case when target > 0 then sales / target * 100 end ach,
      coalesce((select (t ->> 'rate')::numeric from jsonb_array_elements(coalesce(r -> 'bonus_tiers', '[]')) t
                 where b.target > 0 and b.sales / b.target * 100 >= (t ->> 'at')::numeric order by (t ->> 'at')::numeric desc limit 1), 0) brate
      from base b),
  fin as (
    select t.*, round(greatest(case when basis = 'profit' then profit else sales end, 0) * brate / 100, 2) bonus from tier t
     where works or salary > 0 or sales <> 0)
  select coalesce(jsonb_agg(jsonb_build_object('agent_id', id, 'code', code, 'name', name, 'engagement', engagement,
            'sales', round(sales, 2), 'profit', round(profit, 2), 'commission', round(comm, 2), 'target', target,
            'achievement', round(ach, 1), 'bonus_rate', brate, 'bonus', bonus, 'salary', salary,
            'total', round(comm, 2) + bonus + salary) order by code), '[]'),
         coalesce(sum(round(comm, 2)), 0), coalesce(sum(bonus), 0), coalesce(sum(salary), 0)
    into j_agents, j_comm, j_bonus, j_sal from fin;

  select coalesce(sum((x ->> 'net')::numeric), 0), coalesce(sum((x ->> 'profit')::numeric), 0) into paid_sales, paid_profit
    from jsonb_array_elements(j_items) x;
  select coalesce(sum(net), 0), coalesce(sum(cost), 0), coalesce(sum(delivery), 0), count(*) filter (where no_cost)
    into c_sales, c_cogs, c_deliv, c_nocost from v_lines where date between m and m_end;
  select coalesce(sum(amount), 0) into c_exp from expenses where date between m and m_end;
  select coalesce(sum(amount), 0) into c_coll from payments where date between m and m_end;
  contrib := round(c_sales - c_cogs - c_deliv, 2);

  mgr_sal := coalesce((r ->> 'manager_salary')::numeric, 0);
  mgr_rate := coalesce((select (t ->> 'rate')::numeric from jsonb_array_elements(coalesce(r -> 'manager_tiers', '[]')) t
                         where paid_sales >= (t ->> 'from')::numeric order by (t ->> 'from')::numeric desc limit 1),
                       (r ->> 'manager_rate')::numeric, 0);
  mgr_base := round(case mgr_basis
      when 'after_all' then contrib - j_comm - j_bonus - j_sal - mgr_sal - c_exp
      when 'sales' then paid_sales
      else paid_profit - j_comm - j_bonus end, 2);
  mgr_share := round(greatest(mgr_base, 0) * mgr_rate / 100, 2);

  return jsonb_build_object('month', m, 'rules', r, 'status', 'open', 'items', j_items, 'agents', j_agents,
    'manager', jsonb_build_object('salary', mgr_sal, 'rate', mgr_rate, 'basis', mgr_basis, 'base', mgr_base, 'share', mgr_share, 'total', mgr_sal + mgr_share),
    'company', jsonb_build_object('sales', round(c_sales, 2), 'cogs', round(c_cogs, 2), 'delivery', round(c_deliv, 2),
      'contribution', contrib, 'commission', j_comm, 'bonus', j_bonus, 'salaries', j_sal, 'manager_salary', mgr_sal,
      'manager_share', mgr_share, 'expenses', c_exp, 'profit', round(contrib - j_comm - j_bonus - j_sal - mgr_sal - mgr_share - c_exp, 2),
      'collections', c_coll, 'paid_sales', paid_sales, 'lines_without_cost', c_nocost));
end $$;

-- what a signed-in person may see of a month
create or replace function public.month_statement(p_month date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m date := date_trunc('month', p_month)::date; s jsonb; me uuid := my_agent(); role_ text := app_role(); x months;
begin
  if not (perm('commissions','r') or perm('reports','r')) then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into x from months where month = m;
  if found then s := x.statement || jsonb_build_object('status', x.status, 'closed_at', x.closed_at, 'closed_by', x.closed_by, 'paid_on', x.paid_on);
  else s := compute_month(m); end if;
  if role_ = 'agent' then
    return jsonb_build_object('month', m, 'status', s -> 'status', 'paid_on', s -> 'paid_on',
      'agents', (select coalesce(jsonb_agg(a - 'profit'), '[]') from jsonb_array_elements(s -> 'agents') a where a ->> 'agent_id' = me::text),
      'items', (select coalesce(jsonb_agg(a - 'profit'), '[]') from jsonb_array_elements(s -> 'items') a where a ->> 'agent_id' = me::text));
  end if;
  if not perm('reports','r') then s := s - 'company'; end if;
  if not perm('commissions','r') then s := (s - 'agents') - 'items' - 'manager'; end if;
  return s;
end $$;

create or replace function public.close_month(p_month date) returns void language plpgsql security definer set search_path = public as $$
declare m date := date_trunc('month', p_month)::date; s jsonb;
begin
  if not perm('commissions','d') then raise exception 'Not allowed' using errcode = '42501'; end if;
  if m >= date_trunc('month', (now() at time zone 'Asia/Colombo'))::date then raise exception 'A month can only be closed after it has ended'; end if;
  if exists (select 1 from months where month = m) then raise exception 'That month is already closed'; end if;
  s := compute_month(m);
  insert into months (month, statement, closed_by)
    values (m, s, coalesce((select coalesce(nullif(name,''), email) from profiles where id = auth.uid()), ''));
  insert into settled (item_key, month, invoice_id, frac)
    select x ->> 'key', m, (x ->> 'invoice_id')::uuid, (x ->> 'frac')::numeric from jsonb_array_elements(s -> 'items') x;
end $$;
create or replace function public.mark_month_paid(p_month date, p_date date) returns void language plpgsql security definer set search_path = public as $$
begin
  if not perm('commissions','d') then raise exception 'Not allowed' using errcode = '42501'; end if;
  update months set status = 'paid', paid_on = p_date where month = date_trunc('month', p_month)::date;
end $$;
create or replace function public.reopen_month(p_month date) returns void language plpgsql security definer set search_path = public as $$
begin
  if app_role() is distinct from 'admin' then raise exception 'Only the administrator can reopen a month' using errcode = '42501'; end if;
  delete from months where month = date_trunc('month', p_month)::date;
end $$;


-- daily sales, cost and collections for a date range (reports permission)
create or replace function public.daily_summary(p_from date, p_to date) returns table
  (day date, invoices bigint, sales numeric, cogs numeric, delivery numeric, collections numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not perm('reports','r') then raise exception 'Not allowed' using errcode = '42501'; end if;
  return query
  with s as (select v.date d, count(distinct v.invoice_id) n, sum(v.net) net, sum(v.cost) cost, sum(v.delivery) dl
               from v_lines v where v.date between p_from and p_to group by v.date),
       c as (select p.date d, sum(p.amount) amt from payments p where p.date between p_from and p_to group by p.date)
  select coalesce(s.d, c.d), coalesce(s.n, 0), coalesce(s.net, 0), coalesce(s.cost, 0), coalesce(s.dl, 0), coalesce(c.amt, 0)
    from s full join c on c.d = s.d order by 1;
end $$;

-- ---------- backup, restore, clear ----------
create or replace function public.table_list() returns text[] language sql immutable as
$$ select array['settings','commission_rules','areas','agents','agent_targets','products','product_costs','customers',
  'orders','invoices','invoice_lines','line_costs','payments','day_closings','stock_moves','expenses','months','settled','counters'] $$;
create or replace function public.backup_all() returns jsonb language plpgsql security definer set search_path = public as $$
declare t text; out jsonb := '{}'; rows_ jsonb;
begin
  if app_role() is distinct from 'admin' then raise exception 'Not allowed' using errcode = '42501'; end if;
  foreach t in array table_list() loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from public.%I x', t) into rows_;
    out := out || jsonb_build_object(t, rows_);
  end loop;
  return jsonb_build_object('app', 'tpms', 'version', 1, 'tables', out);
end $$;
create or replace function public.restore_all(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare t text; i int; links jsonb; list text[] := table_list();
begin
  if app_role() is distinct from 'admin' then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p ->> 'app' is distinct from 'tpms' then raise exception 'This is not a backup file of this system'; end if;
  perform set_config('app.restoring', '1', true);
  select coalesce(jsonb_object_agg(id, agent_id), '{}') into links from profiles where agent_id is not null;
  for i in reverse array_length(list, 1) .. 1 loop execute format('delete from public.%I where true', list[i]); end loop;
  foreach t in array list loop
    execute format('insert into public.%I select * from jsonb_populate_recordset(null::public.%I, $1)', t, t)
      using coalesce(p -> 'tables' -> t, '[]');
  end loop;
  update profiles set agent_id = (links ->> id::text)::uuid
   where links ? id::text and exists (select 1 from agents a where a.id = (links ->> profiles.id::text)::uuid);
end $$;
-- remove practice sales before going live; keeps products, agents, customers and settings
create or replace function public.clear_transactions() returns void language plpgsql security definer set search_path = public as $$
begin
  if app_role() is distinct from 'admin' then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform set_config('app.restoring', '1', true);
  delete from settled where true; delete from months where true; delete from payments where true; delete from line_costs where true;
  delete from stock_moves where true; delete from invoice_lines where true; delete from invoices where true; delete from orders where true;
  delete from expenses where true; delete from day_closings where true;
  delete from counters where kind in ('inv','ord','exp');
end $$;

-- ---------- live refresh ----------
create or replace function public.bump() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into changes values (tg_table_name, 1) on conflict (name) do update set v = changes.v + 1;
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array table_list() || array['profiles','role_perms'] loop
    if t <> 'counters' then
      execute format('drop trigger if exists bump on public.%I', t);
      execute format('create trigger bump after insert or update or delete on public.%I for each statement execute function public.bump()', t);
    end if;
  end loop;
end $$;
create or replace function public.sync_state() returns jsonb language sql stable security definer set search_path = public as
$$ select coalesce(jsonb_object_agg(name, v), '{}') from changes where app_role() is not null $$;

-- =====================================================================
--  SECURITY: the database enforces the roles, not only the screens
-- =====================================================================
do $$ declare t text; p record; begin
  foreach t in array table_list() || array['profiles','role_perms','changes','app_owner'] loop
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
  end loop;
end $$;

-- simple tables: area permission decides
do $$ declare r record; begin
  for r in select * from (values
     ('commission_rules', 'perm(''commissions'',''r'') and app_role() <> ''agent''', 'app_role() = ''admin'''),
     ('settings', 'app_role() is not null', 'perm(''settings'',''w'')'),
     ('areas', 'app_role() is not null', 'perm(''agents'',''w'')'),
     ('agents', 'perm(''agents'',''r'') or (app_role() is not null and (app_role() <> ''agent'' or id = my_agent()))', 'perm(''agents'',''w'')'),
     ('agent_targets', 'perm(''agents'',''r'') or agent_id = my_agent()', 'perm(''agents'',''w'')'),
     ('products', 'perm(''products'',''r'')', 'perm(''products'',''w'')'),
     ('product_costs', 'perm(''costs'',''r'')', 'perm(''costs'',''w'')')
   ) v(tbl, rd, wr) loop
    execute format('create policy sel on public.%I for select to authenticated using (%s)', r.tbl, r.rd);
    execute format('create policy ins on public.%I for insert to authenticated with check (%s)', r.tbl, r.wr);
    execute format('create policy upd on public.%I for update to authenticated using (%s) with check (%s)', r.tbl, r.wr, r.wr);
    execute format('create policy del on public.%I for delete to authenticated using (%s)', r.tbl, r.wr);
  end loop;
  -- rows that belong to an agent
  for r in select * from (values
     ('customers', 'customers', 'mine(agent_id)'),
     ('orders', 'orders', 'mine(agent_id)'),
     ('invoices', 'sales', 'mine(agent_id)'),
     ('invoice_lines', 'sales', 'exists (select 1 from public.invoices i where i.id = invoice_id)'),
     ('payments', 'collections', 'exists (select 1 from public.invoices i where i.id = invoice_id)'),
     ('day_closings', 'collections', 'mine(agent_id)')
   ) v(tbl, area, own) loop
    execute format('create policy sel on public.%I for select to authenticated using (perm(%L,''r'') and %s)', r.tbl, r.area, r.own);
    execute format('create policy ins on public.%I for insert to authenticated with check (perm(%L,''w'') and %s)', r.tbl, r.area, r.own);
    execute format('create policy upd on public.%I for update to authenticated using (perm(%L,''w'') and %s) with check (perm(%L,''w'') and %s)', r.tbl, r.area, r.own, r.area, r.own);
    -- removing a line while editing an invoice needs edit; removing a whole record needs full
    execute format('create policy del on public.%I for delete to authenticated using (perm(%L,%L) and %s)', r.tbl, r.area,
      case when r.tbl = 'invoice_lines' then 'w' else 'd' end, r.own);
  end loop;
  for r in select * from (values ('stock_moves','stock'), ('expenses','expenses')) v(tbl, area) loop
    execute format('create policy sel on public.%I for select to authenticated using (perm(%L,''r''))', r.tbl, r.area);
    execute format('create policy ins on public.%I for insert to authenticated with check (perm(%L,''w''))', r.tbl, r.area);
    execute format('create policy upd on public.%I for update to authenticated using (perm(%L,''w'')) with check (perm(%L,''w''))', r.tbl, r.area, r.area);
    execute format('create policy del on public.%I for delete to authenticated using (perm(%L,''d''))', r.tbl, r.area);
  end loop;
end $$;
create policy sel on public.profiles for select to authenticated using (id = auth.uid() or app_role() = 'admin');
create policy upd on public.profiles for update to authenticated using (id = auth.uid() or app_role() = 'admin') with check (id = auth.uid() or app_role() = 'admin');
create policy sel on public.role_perms for select to authenticated using (true);
create policy sel on public.months for select to authenticated using (perm('commissions','r') and app_role() <> 'agent');

grant usage on schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
do $$ begin if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on all tables in schema public from anon'; end if; end $$;
revoke all on public.v_lines, public.line_costs, public.counters, public.settled, public.changes, public.app_owner from authenticated;
grant select, insert, update, delete on public.settings, public.commission_rules, public.areas, public.agents, public.agent_targets,
  public.products, public.product_costs, public.customers, public.invoices, public.invoice_lines, public.payments,
  public.day_closings, public.orders, public.stock_moves, public.expenses to authenticated;
revoke insert, update, delete on public.months, public.role_perms, public.profiles from authenticated;
grant select on public.months, public.role_perms, public.profiles to authenticated;
grant update (name, role, active, agent_id) on public.profiles to authenticated;

revoke execute on all functions in schema public from public, authenticated;
grant execute on function public.app_role(), public.my_agent(), public.perm(text,text), public.mine(uuid), public.restoring(),
  public.is_closed(date), public.table_list(), public.set_role_perm(text,text,text), public.save_invoice(jsonb), public.stock_levels(),
  public.apply_missing_costs(), public.month_statement(date), public.close_month(date), public.mark_month_paid(date,date),
  public.reopen_month(date), public.daily_summary(date,date), public.backup_all(), public.restore_all(jsonb), public.clear_transactions(), public.sync_state(), public.ensure_profile(), public.current_uid()
  to authenticated;

-- =====================================================================
--  STARTING VALUES from the Excel workbook (all editable in the app)
-- =====================================================================
insert into public.role_perms (role, area, level)
select r, a, l from (values
  ('manager','sales','full'),('manager','collections','edit'),('manager','customers','full'),('manager','orders','full'),
  ('manager','stock','edit'),('manager','expenses','edit'),('manager','products','view'),('manager','costs','view'),
  ('manager','agents','edit'),('manager','commissions','view'),('manager','reports','view'),('manager','settings','none'),
  ('accounts','sales','edit'),('accounts','collections','full'),('accounts','customers','edit'),('accounts','orders','edit'),
  ('accounts','stock','view'),('accounts','expenses','full'),('accounts','products','view'),('accounts','costs','view'),
  ('accounts','agents','view'),('accounts','commissions','full'),('accounts','reports','view'),('accounts','settings','none'),
  ('store','sales','view'),('store','collections','none'),('store','customers','view'),('store','orders','edit'),
  ('store','stock','edit'),('store','expenses','none'),('store','products','view'),('store','costs','none'),
  ('store','agents','none'),('store','commissions','none'),('store','reports','none'),('store','settings','none'),
  ('agent','sales','edit'),('agent','collections','edit'),('agent','customers','edit'),('agent','orders','edit'),
  ('agent','stock','none'),('agent','expenses','none'),('agent','products','view'),('agent','costs','none'),
  ('agent','agents','none'),('agent','commissions','view'),('agent','reports','none'),('agent','settings','none')
) v(r, a, l) on conflict do nothing;

insert into public.commission_rules (effective_from, data, note) values ('2020-01-01', '{
  "agent_basis": "profit", "agent_rate": 10, "agent_rates": {}, "product_rates": {},
  "bonus_tiers": [{"at": 100, "rate": 5}],
  "eligibility": "paid", "month_by": "paid",
  "manager_salary": 0, "manager_rate": 10, "manager_basis": "after_agent", "manager_tiers": [],
  "full_salary": 30000, "part_salary": 18000, "delivery_rate": 5
}', 'Starting values from the Excel workbook') on conflict do nothing;

insert into public.settings (id, data) values (1, '{
  "shopName": "Thalawaththage Products", "tagline": "", "address": "", "phone": "", "email": "", "website": "", "logo": "", "signature": "",
  "currency": "Rs.", "taxLabel": "VAT", "taxRate": 0, "theme": "emerald", "accent": "",
  "prefixes": {"inv": "INV-", "ord": "ORD-", "exp": "EXP-", "ag": "AG-", "cust": "CUST-"},
  "expenseCats": "Production materials, Packaging, Transport & delivery, Marketing & samples, Office & admin, Phone, Rent, Utilities, Compliance & setup, Other",
  "invoiceNote": "Thank you for your business.", "paymentInfo": "",
  "capital": 1000000,
  "allocation": [{"name":"Opening inventory / first production","amount":360000},{"name":"Agent payroll reserve","amount":300000},
    {"name":"Transport / delivery reserve","amount":100000},{"name":"Marketing / samples / displays","amount":50000},
    {"name":"Packaging / compliance / setup","amount":50000},{"name":"Emergency cash reserve","amount":140000}],
  "forecast": {"start": "", "targets": [600000, 800000, 1000000], "growth": 8, "productCost": 60, "overhead": 30000, "bonusReach": 60, "payroll": null}
}') on conflict do nothing;

insert into public.products (code, name, pack, notes) values
  ('TP-CAR-20', 'Cardamom card', '1 card = 20 mini packs', 'Flagship; approx. 35-40 pods each'),
  ('TP-TEA-100', 'Tea leaves', '100 g pack', ''),
  ('TP-TEA-250', 'Tea leaves', '250 g pack', ''),
  ('TP-CIN-50', 'Cinnamon', '50 g pack', ''),
  ('TP-CIN-100', 'Cinnamon', '100 g pack', '')
on conflict (code) do nothing;
