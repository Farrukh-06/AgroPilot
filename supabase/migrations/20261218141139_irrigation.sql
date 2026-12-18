-- Irrigation log and schedule (greenhouses and farm fields).
-- irrigation_plans: one per site (cost center): water every N days, with the usual amount.
-- irrigation_events: each watering, optionally with a fertilizer dissolved in the water (fertigation),
-- which is taken out of stock and booked as a cost for that site, exactly like the spraying log.

create table public.irrigation_plans (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  cost_center_id uuid not null references public.cost_centers(id) on delete cascade,
  every_days integer not null check (every_days between 1 and 60),
  duration_min integer check (duration_min is null or duration_min between 1 and 1440),
  water_m3 numeric check (water_m3 is null or water_m3 > 0),
  notes text check (length(notes) <= 300),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, cost_center_id)
);
create index irrigation_plans_cc on public.irrigation_plans (cost_center_id);

create table public.irrigation_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  cost_center_id uuid not null references public.cost_centers(id) on delete cascade,
  crop_cycle_id uuid references public.crop_cycles(id) on delete set null,
  irrigated_on date not null,
  duration_min integer check (duration_min is null or duration_min between 1 and 1440),
  water_m3 numeric check (water_m3 is null or water_m3 > 0),
  ec numeric check (ec is null or ec between 0 and 20),
  ph numeric check (ph is null or ph between 0 and 14),
  product_id uuid references public.products(id) on delete set null,
  product_name text check (length(product_name) <= 120),
  quantity_used numeric check (quantity_used is null or quantity_used > 0),
  operator text check (length(operator) <= 80),
  notes text check (length(notes) <= 500),
  expense_id uuid references public.expenses(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index irrigation_events_org_date on public.irrigation_events (organization_id, irrigated_on desc);
create index irrigation_events_cc_date on public.irrigation_events (cost_center_id, irrigated_on desc);
create index irrigation_events_cycle on public.irrigation_events (crop_cycle_id);
create index irrigation_events_product on public.irrigation_events (product_id);
create index irrigation_events_expense on public.irrigation_events (expense_id);

alter table public.irrigation_plans enable row level security;
alter table public.irrigation_events enable row level security;
create policy irrigation_plans_select on public.irrigation_plans for select to authenticated
  using (private.has_permission(organization_id, 'production.read'));
create policy irrigation_events_select on public.irrigation_events for select to authenticated
  using (private.has_permission(organization_id, 'production.read'));
revoke all on public.irrigation_plans, public.irrigation_events from anon, authenticated;
grant select on public.irrigation_plans, public.irrigation_events to authenticated;

-- Record one watering. A fertilizer quantity takes it out of stock (needs inventory.write).
create or replace function public.record_irrigation(
  p_org uuid, p_site uuid, p_cycle uuid, p_date date, p_duration integer, p_water numeric, p_ec numeric, p_ph numeric,
  p_product uuid, p_qty numeric, p_warehouse uuid, p_operator text, p_notes text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_site text; v_name text; v_exp uuid; v_id uuid;
begin
  v_user := private.require_perm(p_org, 'production.write');
  select name into v_site from public.cost_centers where id = p_site and organization_id = p_org;
  if not found then raise exception 'err.not_found'; end if;
  if p_cycle is not null then
    perform 1 from public.crop_cycles where id = p_cycle and organization_id = p_org and cost_center_id = p_site;
    if not found then raise exception 'err.not_found'; end if;
  end if;
  if p_date is null or p_date > current_date + 1 then raise exception 'err.date'; end if;
  if p_duration is null and p_water is null then raise exception 'err.irrigation_amount'; end if;

  if p_product is not null then
    select name into v_name from public.products where id = p_product and organization_id = p_org;
    if not found then raise exception 'Product not found'; end if;
  end if;
  if coalesce(p_qty, 0) > 0 then
    if p_product is null or p_warehouse is null then raise exception 'err.treatment_stock_pair'; end if;
    select (public.record_stock_out(p_org, p_product, p_warehouse, null, p_qty, p_date, 'consumption', p_site,
              'Suvarma ilə gübrələmə: ' || v_site) ->> 'expense_id')::uuid
      into v_exp;
  end if;

  insert into public.irrigation_events (organization_id, cost_center_id, crop_cycle_id, irrigated_on, duration_min, water_m3, ec, ph,
    product_id, product_name, quantity_used, operator, notes, expense_id, created_by)
  values (p_org, p_site, p_cycle, p_date, p_duration, p_water, p_ec, p_ph, p_product, v_name, nullif(p_qty, 0),
    nullif(trim(p_operator), ''), nullif(trim(p_notes), ''), v_exp, v_user)
  returning id into v_id;
  return v_id;
end $$;

-- Delete a watering; a fertilizer it took from stock goes back (through cancel_record, so owner/admin/manager only).
create or replace function public.delete_irrigation(p_org uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  perform private.require_perm(p_org, 'production.write');
  select id, expense_id into t from public.irrigation_events where id = p_id and organization_id = p_org for update;
  if not found then raise exception 'err.not_found'; end if;
  if t.expense_id is not null then perform public.cancel_record(p_org, 'expense', t.expense_id); end if;
  delete from public.irrigation_events where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- Create or change a site's schedule.
create or replace function public.save_irrigation_plan(p_org uuid, p_site uuid, p_every integer, p_duration integer, p_water numeric, p_notes text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_id uuid;
begin
  v_user := private.require_perm(p_org, 'production.write');
  perform 1 from public.cost_centers where id = p_site and organization_id = p_org;
  if not found then raise exception 'err.not_found'; end if;
  if p_every is null or p_every < 1 or p_every > 60 then raise exception 'err.number'; end if;
  insert into public.irrigation_plans (organization_id, cost_center_id, every_days, duration_min, water_m3, notes, created_by)
  values (p_org, p_site, p_every, p_duration, p_water, nullif(trim(p_notes), ''), v_user)
  on conflict (organization_id, cost_center_id) do update
     set every_days = excluded.every_days, duration_min = excluded.duration_min, water_m3 = excluded.water_m3,
         notes = excluded.notes, updated_at = now()
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.delete_irrigation_plan(p_org uuid, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm(p_org, 'production.write');
  delete from public.irrigation_plans where id = p_id and organization_id = p_org;
  if not found then raise exception 'err.not_found'; end if;
end $$;

revoke all on function public.record_irrigation(uuid, uuid, uuid, date, integer, numeric, numeric, numeric, uuid, numeric, uuid, text, text) from public, anon;
revoke all on function public.delete_irrigation(uuid, uuid) from public, anon;
revoke all on function public.save_irrigation_plan(uuid, uuid, integer, integer, numeric, text) from public, anon;
revoke all on function public.delete_irrigation_plan(uuid, uuid) from public, anon;
grant execute on function public.record_irrigation(uuid, uuid, uuid, date, integer, numeric, numeric, numeric, uuid, numeric, uuid, text, text) to authenticated;
grant execute on function public.delete_irrigation(uuid, uuid) to authenticated;
grant execute on function public.save_irrigation_plan(uuid, uuid, integer, integer, numeric, text) to authenticated;
grant execute on function public.delete_irrigation_plan(uuid, uuid) to authenticated;
