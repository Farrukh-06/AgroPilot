-- Platform admin activity feed: what each business recorded, newest first.
-- Built from the records themselves (product names, quantities, amounts, parties),
-- not from audit_logs, which store ids only. Platform admins only.

create or replace function public.admin_activity(p_org uuid default null, p_before timestamptz default null, p_limit int default 150)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_lim int := least(greatest(coalesce(p_limit, 150), 1), 500);
  v_before timestamptz := coalesce(p_before, 'infinity'::timestamptz);
  v jsonb;
begin
  perform private.require_platform_admin();

  with ev as (
    -- sales (with their lines)
    (select s.created_at at, s.organization_id org, s.created_by uid,
            case when s.is_opening then 'debt_customer' else 'sale' end kind, s.sale_date d,
            s.total_amount amount, c.name party, s.notes note,
            (select jsonb_agg(jsonb_build_object('product', p.name, 'qty', i.quantity, 'unit', p.unit, 'price', i.unit_price) order by p.name)
               from public.sale_items i join public.products p on p.id = i.product_id where i.sale_id = s.id) items
       from public.sales s left join public.customers c on c.id = s.customer_id
      where (p_org is null or s.organization_id = p_org) and s.created_at < v_before
      order by s.created_at desc limit v_lim)
    union all
    -- purchases (with their lines)
    (select pu.created_at, pu.organization_id, pu.created_by,
            case when pu.is_opening then 'debt_supplier' else 'purchase' end, pu.purchase_date,
            pu.total_amount, su.name, pu.notes,
            (select jsonb_agg(jsonb_build_object('product', p.name, 'qty', i.quantity, 'unit', p.unit, 'price', i.unit_cost) order by p.name)
               from public.purchase_items i join public.products p on p.id = i.product_id where i.purchase_id = pu.id)
       from public.purchases pu left join public.suppliers su on su.id = pu.supplier_id
      where (p_org is null or pu.organization_id = p_org) and pu.created_at < v_before
      order by pu.created_at desc limit v_lim)
    union all
    -- stock moves that are not part of a sale, purchase or harvest
    (select m.created_at, m.organization_id, m.created_by, 'stock_' || m.movement_type, m.movement_date,
            abs(m.total_value), w.name, m.notes,
            jsonb_build_array(jsonb_build_object('product', p.name, 'qty', abs(m.quantity), 'unit', p.unit))
       from public.stock_movements m
       join public.products p on p.id = m.product_id
       left join public.warehouses w on w.id = m.warehouse_id
      where (p_org is null or m.organization_id = p_org) and m.created_at < v_before
        and m.sale_id is null and m.purchase_id is null and m.movement_type <> 'transfer_out'
        and not exists (select 1 from public.harvests h where h.batch_id = m.batch_id and h.posted_to_stock and m.movement_type = 'adjustment_in')
        and not (m.expense_id is not null and exists (select 1 from public.crop_treatments ct where ct.expense_id = m.expense_id))
      order by m.created_at desc limit v_lim)
    union all
    -- payments received / paid
    (select x.created_at, x.organization_id, x.created_by, x.kind::text, x.paid_on, x.amount,
            coalesce(c.name, su.name), x.notes, null::jsonb
       from public.payments x
       left join public.sales s on s.id = x.sale_id left join public.customers c on c.id = s.customer_id
       left join public.purchases pu on pu.id = x.purchase_id left join public.suppliers su on su.id = pu.supplier_id
      where (p_org is null or x.organization_id = p_org) and x.created_at < v_before
      order by x.created_at desc limit v_lim)
    union all
    -- manual expenses
    (select e.created_at, e.organization_id, e.created_by, 'expense', e.expense_date, e.amount, e.category,
            e.description, null::jsonb
       from public.expenses e
      where (p_org is null or e.organization_id = p_org) and e.created_at < v_before and e.source_type = 'manual'
      order by e.created_at desc limit v_lim)
    union all
    -- manual income
    (select n.created_at, n.organization_id, n.created_by, 'income', n.income_date, n.amount, n.category,
            n.description, null::jsonb
       from public.incomes n
      where (p_org is null or n.organization_id = p_org) and n.created_at < v_before and n.source_type = 'manual'
      order by n.created_at desc limit v_lim)
    union all
    -- harvests
    (select h.created_at, h.organization_id, h.created_by, 'harvest', h.harvest_date, null::numeric, cy.crop, h.notes,
            jsonb_build_array(jsonb_build_object('product', coalesce(p.name, cy.crop), 'qty', h.quantity, 'unit', h.unit))
       from public.harvests h join public.crop_cycles cy on cy.id = h.crop_cycle_id left join public.products p on p.id = h.product_id
      where (p_org is null or h.organization_id = p_org) and h.created_at < v_before
      order by h.created_at desc limit v_lim)
    union all
    -- spraying / treatments
    (select t.created_at, t.organization_id, t.created_by, 'treatment', t.treated_on, null::numeric, cy.crop,
            concat_ws(' · ', t.target, case when t.dose is not null then t.dose::text || ' ' || coalesce(t.dose_unit, '') end, t.notes),
            jsonb_build_array(jsonb_build_object('product', t.product_name, 'qty', t.quantity_used, 'unit', p.unit))
       from public.crop_treatments t join public.crop_cycles cy on cy.id = t.crop_cycle_id left join public.products p on p.id = t.product_id
      where (p_org is null or t.organization_id = p_org) and t.created_at < v_before
      order by t.created_at desc limit v_lim)
    union all
    -- new products, customers, suppliers
    (select p.created_at, p.organization_id, null::uuid, 'new_product', p.created_at::date, null::numeric, p.name, p.unit, null::jsonb
       from public.products p where (p_org is null or p.organization_id = p_org) and p.created_at < v_before
      order by p.created_at desc limit v_lim)
    union all
    (select c.created_at, c.organization_id, null::uuid, 'new_customer', c.created_at::date, null::numeric, c.name, c.phone, null::jsonb
       from public.customers c where (p_org is null or c.organization_id = p_org) and c.created_at < v_before
      order by c.created_at desc limit v_lim)
    union all
    (select s.created_at, s.organization_id, null::uuid, 'new_supplier', s.created_at::date, null::numeric, s.name, s.phone, null::jsonb
       from public.suppliers s where (p_org is null or s.organization_id = p_org) and s.created_at < v_before
      order by s.created_at desc limit v_lim)
    union all
    -- cancellations (snapshot of what was removed)
    (select a.created_at, a.organization_id, a.user_id, 'cancel_' || a.table_name, (a.metadata->>'date')::date,
            nullif(a.metadata->>'amount', '')::numeric, coalesce(a.metadata->>'party', a.metadata->>'product'),
            a.metadata->>'description', a.metadata->'items'
       from public.audit_logs a
      where (p_org is null or a.organization_id = p_org) and a.created_at < v_before and a.action like '%.cancelled'
      order by a.created_at desc limit v_lim)
  ),
  top as (select * from ev order by at desc limit v_lim)
  select jsonb_build_object(
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'at', t.at, 'kind', t.kind, 'date', t.d, 'amount', t.amount, 'party', t.party, 'note', t.note, 'items', t.items,
        'org_id', o.id, 'org', o.name, 'slug', o.slug,
        'user', coalesce(pr.full_name, u.email)) order by t.at desc)
        from top t
        join public.organizations o on o.id = t.org
        left join public.profiles pr on pr.id = t.uid
        left join auth.users u on u.id = t.uid), '[]'::jsonb),
    'orgs', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name) order by o.name), '[]'::jsonb) from public.organizations o),
    'has_more', (select count(*) from ev) > v_lim
  ) into v;
  return v;
end $$;

revoke all on function public.admin_activity(uuid, timestamptz, int) from public, anon;
grant execute on function public.admin_activity(uuid, timestamptz, int) to authenticated;
