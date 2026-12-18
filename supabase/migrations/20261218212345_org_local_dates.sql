-- Use the business's local date (Asia/Baku by default), not the database's UTC date.
-- Between 00:00 and 04:00 Baku time UTC is still "yesterday", which made crop_cost_report
-- drop every cost of a crop whose first harvest was dated today, and shifted month edges
-- of the stock trend chart.

CREATE OR REPLACE FUNCTION public.crop_cost_report(p_org uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb;
  v_tz text := coalesce((select timezone from public.organization_settings where organization_id = p_org), 'Asia/Baku');
  v_today date := private.org_today(p_org);
begin
  if not (private.has_permission(p_org, 'production.read') and private.has_permission(p_org, 'finance.read')) then
    raise exception 'Not allowed';
  end if;
  with cyc as (
    select c.id, c.cost_center_id, c.crop, c.variety, c.stage, c.area, c.expected_yield, c.yield_unit, c.planted_on,
           coalesce(c.planted_on, h.first_on, (c.created_at at time zone v_tz)::date) as d0,
           case when c.stage = 'completed' then coalesce(h.last_on, (c.updated_at at time zone v_tz)::date)
                else greatest(v_today, coalesce(h.last_on, v_today)) end as d1,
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
    'unallocated_direct', coalesce((select sum(e.amount) from exp e where e.cost_center_id is not null
                                     and not exists (select 1 from direct_alloc d where d.expense_id = e.id)), 0),
    'unallocated_shared', coalesce((select sum(e.amount) from exp e where e.cost_center_id is null and e.category <> 'inventory_loss'
                                     and not exists (select 1 from shared_alloc d where d.expense_id = e.id)), 0)
  ) into v;
  return v;
end $function$;

CREATE OR REPLACE FUNCTION public.inventory_trend(p_org uuid, p_months integer DEFAULT 6)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_n int := greatest(1, least(coalesce(p_months, 6), 24)); v jsonb; v_today date;
begin
  perform private.require_perm(p_org, 'inventory.read');
  v_today := private.org_today(p_org);
  select coalesce(jsonb_agg(jsonb_build_object(
      'month', m::date,
      'closing_value', coalesce((select sum(total_value) from public.stock_movements where organization_id = p_org and movement_date < (m + interval '1 month')::date), 0),
      'stock_in', coalesce((select sum(total_value) from public.stock_movements where organization_id = p_org and movement_date >= m::date and movement_date < (m + interval '1 month')::date
                             and movement_type in ('opening', 'purchase_receipt', 'adjustment_in')), 0),
      'stock_out', coalesce((select -sum(total_value) from public.stock_movements where organization_id = p_org and movement_date >= m::date and movement_date < (m + interval '1 month')::date
                              and movement_type in ('consumption', 'sale', 'write_off')), 0)
    ) order by m), '[]'::jsonb)
  into v
  from generate_series(date_trunc('month', v_today) - ((v_n - 1) * interval '1 month'), date_trunc('month', v_today), interval '1 month') m;
  return v;
end $function$;
