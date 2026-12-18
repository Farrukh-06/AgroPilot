-- Greenhouse: spraying log (dərmanlama jurnalı) and cost per kg (maya dəyəri) per crop cycle.

-- ---------------------------------------------------------------- spraying log
create table public.crop_treatments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  crop_cycle_id uuid not null references public.crop_cycles(id) on delete cascade,
  cost_center_id uuid references public.cost_centers(id) on delete set null,
  treated_on date not null,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null check (length(product_name) between 1 and 120),
  active_ingredient text check (length(active_ingredient) <= 120),
  target text check (length(target) <= 120),
  dose numeric check (dose is null or dose >= 0),
  dose_unit text check (length(dose_unit) <= 20),
  quantity_used numeric check (quantity_used is null or quantity_used > 0),
  phi_days integer not null default 0 check (phi_days between 0 and 365),
  -- First day the crop may be harvested again (pre-harvest interval).
  safe_harvest_on date generated always as (treated_on + phi_days) stored,
  operator text check (length(operator) <= 80),
  notes text check (length(notes) <= 500),
  expense_id uuid references public.expenses(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index crop_treatments_org_date on public.crop_treatments (organization_id, treated_on desc);
create index crop_treatments_cycle on public.crop_treatments (crop_cycle_id, safe_harvest_on);
create index crop_treatments_product on public.crop_treatments (product_id);
create index crop_treatments_cc on public.crop_treatments (cost_center_id);
create index crop_treatments_expense on public.crop_treatments (expense_id);

alter table public.crop_treatments enable row level security;
create policy crop_treatments_select on public.crop_treatments for select to authenticated
  using (private.has_permission(organization_id, 'production.read'));
-- Writes go through record_treatment / delete_treatment only.
revoke all on public.crop_treatments from anon, authenticated;
grant select on public.crop_treatments to authenticated;

create or replace function public.record_treatment(
  p_org uuid, p_cycle uuid, p_date date, p_product uuid, p_product_name text, p_active text, p_target text,
  p_dose numeric, p_dose_unit text, p_qty numeric, p_warehouse uuid, p_phi integer, p_operator text, p_notes text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid; c record; p record; v_name text; v_active text; v_phi integer; v_exp uuid; v_id uuid;
begin
  v_user := private.require_perm(p_org, 'production.write');
  select id, cost_center_id, crop into c from public.crop_cycles where id = p_cycle and organization_id = p_org;
  if not found then raise exception 'err.not_found'; end if;
  if p_date is null or p_date > current_date + 1 then raise exception 'err.date'; end if;

  v_name := nullif(trim(p_product_name), ''); v_active := nullif(trim(p_active), ''); v_phi := p_phi;
  if p_product is not null then
    select id, name, attributes into p from public.products where id = p_product and organization_id = p_org;
    if not found then raise exception 'Product not found'; end if;
    v_name := coalesce(v_name, p.name);
    v_active := coalesce(v_active, nullif(p.attributes->>'active_ingredient', ''));
    if v_phi is null and (p.attributes->>'phi_days') ~ '^\d{1,3}$' then v_phi := (p.attributes->>'phi_days')::int; end if;
  end if;
  if v_name is null then raise exception 'err.required'; end if;
  v_phi := coalesce(v_phi, 0);
  if v_phi < 0 or v_phi > 365 then raise exception 'err.number'; end if;

  -- Taking the product from stock books it as this greenhouse's input cost.
  if coalesce(p_qty, 0) > 0 then
    if p_product is null or p_warehouse is null then raise exception 'err.treatment_stock_pair'; end if;
    select (public.record_stock_out(p_org, p_product, p_warehouse, null, p_qty, p_date, 'consumption', c.cost_center_id,
              'Dərmanlama: ' || c.crop || coalesce(' — ' || nullif(trim(p_target), ''), '')) ->> 'expense_id')::uuid
      into v_exp;
  end if;

  insert into public.crop_treatments (organization_id, crop_cycle_id, cost_center_id, treated_on, product_id, product_name,
    active_ingredient, target, dose, dose_unit, quantity_used, phi_days, operator, notes, expense_id, created_by)
  values (p_org, p_cycle, c.cost_center_id, p_date, p_product, v_name, v_active, nullif(trim(p_target), ''), p_dose,
    nullif(trim(p_dose_unit), ''), nullif(p_qty, 0), v_phi, nullif(trim(p_operator), ''), nullif(trim(p_notes), ''), v_exp, v_user)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.delete_treatment(p_org uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  perform private.require_perm(p_org, 'production.write');
  select id, expense_id into t from public.crop_treatments where id = p_id and organization_id = p_org for update;
  if not found then raise exception 'err.not_found'; end if;
  -- Put the product back in stock and remove its cost (checks inventory rights itself).
  if t.expense_id is not null then perform public.cancel_record(p_org, 'expense', t.expense_id); end if;
  delete from public.crop_treatments where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.record_treatment(uuid, uuid, date, uuid, text, text, text, numeric, text, numeric, uuid, integer, text, text) from public, anon;
revoke all on function public.delete_treatment(uuid, uuid) from public, anon;
grant execute on function public.record_treatment(uuid, uuid, date, uuid, text, text, text, numeric, text, numeric, uuid, integer, text, text) to authenticated;
grant execute on function public.delete_treatment(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- cost per kg
-- Harvest units that convert to kilograms.
create or replace function private.kg_factor(p_unit text) returns numeric
language sql immutable set search_path = '' as $$
  select case lower(trim(coalesce(p_unit, '')))
    when 'kq' then 1 when 'kg' then 1 when 'кг' then 1
    when 'ton' then 1000 when 't' then 1000 when 'т' then 1000 when 'тонна' then 1000
    when 'sentner' then 100 when 'ц' then 100
    when 'q' then 0.001 when 'qr' then 0.001 when 'qram' then 0.001 when 'g' then 0.001 when 'г' then 0.001
    else null end
$$;

-- Cost per kg for every crop cycle of an organization.
-- * A cycle runs from planting to its last harvest (or today while it is not completed).
-- * Costs booked to a greenhouse go to the cycles growing there in that month, by area x days grown.
-- * General costs (no greenhouse: salaries, rent, transport...) go to every cycle growing in that month, the same way.
--   Stock written off as loss is not a growing cost and is left out.
-- * Average selling price: sales of the products the harvest was posted to, from planting to 30 days after the last harvest.
create or replace function public.crop_cost_report(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not (private.has_permission(p_org, 'production.read') and private.has_permission(p_org, 'finance.read')) then
    raise exception 'Not allowed';
  end if;
  with cyc as (
    select c.id, c.cost_center_id, c.crop, c.variety, c.stage, c.area, c.expected_yield, c.yield_unit, c.planted_on,
           coalesce(c.planted_on, h.first_on, c.created_at::date) as d0,
           case when c.stage = 'completed' then coalesce(h.last_on, c.updated_at::date) else current_date end as d1,
           coalesce(nullif(c.area, 0), nullif(cc.area, 0), 1) as w,
           h.last_on
      from public.crop_cycles c
      left join public.cost_centers cc on cc.id = c.cost_center_id
      left join lateral (select min(harvest_date) first_on, max(harvest_date) last_on from public.harvests where crop_cycle_id = c.id) h on true
     where c.organization_id = p_org
  ),
  exp as (
    select id, amount, expense_date, cost_center_id, category from public.expenses where organization_id = p_org
  ),
  -- Bills and salaries cover a month, so a cost is shared among the cycles growing in that calendar month,
  -- weighted by area x days grown in that month.
  emonth as (
    select e.*, date_trunc('month', e.expense_date)::date m0, (date_trunc('month', e.expense_date) + interval '1 month - 1 day')::date m1 from exp e
  ),
  wt as (
    select e.id expense_id, y.id cycle_id, y.cost_center_id,
           y.w * (least(y.d1, e.m1) - greatest(y.d0, e.m0) + 1) weight
      from emonth e join cyc y on y.d0 <= e.m1 and y.d1 >= e.m0 and y.d0 <= y.d1
  ),
  direct_alloc as (
    select w.cycle_id, e.id expense_id, e.category, e.amount * w.weight / sum(w.weight) over (partition by e.id) amt
      from emonth e join wt w on w.expense_id = e.id and w.cost_center_id = e.cost_center_id
  ),
  shared_alloc as (
    select w.cycle_id, e.id expense_id, e.category, e.amount * w.weight / sum(w.weight) over (partition by e.id) amt
      from emonth e join wt w on w.expense_id = e.id
     where e.cost_center_id is null and e.category <> 'inventory_loss'
  ),
  harv as (
    select h.crop_cycle_id,
           sum(h.qsum * private.kg_factor(h.unit)) filter (where private.kg_factor(h.unit) is not null) kg,
           jsonb_object_agg(h.unit, h.qsum) filter (where private.kg_factor(h.unit) is null) other
      from (select crop_cycle_id, unit, sum(quantity) qsum from public.harvests where organization_id = p_org group by 1, 2) h
     group by h.crop_cycle_id
  ),
  price as (
    select y.id cycle_id, sum(si.line_total) revenue, sum(si.quantity * private.kg_factor(pr.unit)) kg_sold
      from cyc y
      join public.sale_items si on si.product_id in (select distinct product_id from public.harvests where crop_cycle_id = y.id and product_id is not null)
      join public.sales s on s.id = si.sale_id and s.sale_date between y.d0 and coalesce(y.last_on, y.d1) + 30
      join public.products pr on pr.id = si.product_id and private.kg_factor(pr.unit) is not null
     group by y.id
  ),
  rows as (
    select y.id, y.cost_center_id, y.crop, y.variety, y.stage, y.area, y.planted_on, y.d0, y.d1, y.expected_yield, y.yield_unit,
           coalesce((select sum(amt) from direct_alloc d where d.cycle_id = y.id), 0) direct_cost,
           coalesce((select sum(amt) from shared_alloc d where d.cycle_id = y.id), 0) shared_cost,
           (select jsonb_object_agg(category, amt) from (
              select category, sum(amt) amt from (select category, amt from direct_alloc where cycle_id = y.id
                                                  union all select category, amt from shared_alloc where cycle_id = y.id) a
               group by category) b) by_category,
           coalesce(hv.kg, 0) kg, hv.other,
           case when pc.kg_sold > 0 then pc.revenue / pc.kg_sold end avg_price, pc.kg_sold
      from cyc y left join harv hv on hv.crop_cycle_id = y.id left join price pc on pc.cycle_id = y.id
  )
  select jsonb_build_object(
    'cycles', coalesce((select jsonb_agg(to_jsonb(r) order by r.d0 desc) from rows r), '[]'::jsonb),
    -- Costs that fell on no growing cycle (a greenhouse standing empty between crops, or no crop at all).
    'unallocated_direct', coalesce((select sum(e.amount) from exp e where e.cost_center_id is not null
                                     and not exists (select 1 from direct_alloc d where d.expense_id = e.id)), 0),
    'unallocated_shared', coalesce((select sum(e.amount) from exp e where e.cost_center_id is null and e.category <> 'inventory_loss'
                                     and not exists (select 1 from shared_alloc d where d.expense_id = e.id)), 0)
  ) into v;
  return v;
end $$;

revoke all on function public.crop_cost_report(uuid) from public, anon;
grant execute on function public.crop_cost_report(uuid) to authenticated;
revoke all on function private.kg_factor(text) from public, anon;
