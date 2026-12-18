-- Cancelling records entered by mistake.
-- A cancelled record is removed together with everything it caused (stock, income, debt, payments) and
-- the cancellation is kept in audit_logs (action '<kind>.cancelled') with a snapshot, shown as history.
--
-- Stock is valued at moving average cost per product (products.inventory_value = sum of its movements).
-- * Stock that left (sale, consumption, write-off) is put back with exactly the value it took out.
-- * Stock that came in (purchase, opening stock, correction) can only be taken back while nothing of that
--   product has left since; otherwise the remaining stock's average cost would be wrong. err.cancel_stock_used.

-- ---------- helpers ----------

/** Puts back stock that a sale / consumption / write-off took out, then deletes those movements. */
create or replace function private.undo_stock_out(p_org uuid, p_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare m record;
begin
  -- lock products first, in a fixed order
  perform 1 from public.products where organization_id = p_org
     and id in (select product_id from public.stock_movements where id = any(p_ids)) order by id for update;
  for m in select * from public.stock_movements where organization_id = p_org and id = any(p_ids) loop
    if m.quantity >= 0 then raise exception 'err.generic'; end if;
    update public.stock_batches set qty_on_hand = qty_on_hand - m.quantity where id = m.batch_id;
    update public.products set qty_on_hand = qty_on_hand - m.quantity, inventory_value = inventory_value - m.total_value
     where id = m.product_id;
  end loop;
  delete from public.stock_movements where organization_id = p_org and id = any(p_ids);
end $$;

/** Takes back stock that came in (purchase, opening, correction), then deletes those movements. */
create or replace function private.undo_stock_in(p_org uuid, p_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare m record; v_avail numeric;
begin
  perform 1 from public.products where organization_id = p_org
     and id in (select product_id from public.stock_movements where id = any(p_ids)) order by id for update;
  for m in select * from public.stock_movements where organization_id = p_org and id = any(p_ids) order by created_at, id loop
    if m.quantity <= 0 then raise exception 'err.generic'; end if;
    -- Something of this product was sold, used or written off afterwards: its cost already included these units.
    perform 1 from public.stock_movements o
     where o.organization_id = p_org and o.product_id = m.product_id and o.quantity < 0
       and o.movement_type <> 'transfer_out' and o.created_at > m.created_at;
    if found then raise exception 'err.cancel_stock_used'; end if;
    select qty_on_hand into v_avail from public.stock_batches where id = m.batch_id for update;
    if v_avail is null or v_avail < m.quantity then raise exception 'err.cancel_stock_used'; end if;
    update public.stock_batches set qty_on_hand = qty_on_hand - m.quantity where id = m.batch_id;
    update public.products set qty_on_hand = qty_on_hand - m.quantity, inventory_value = inventory_value - m.total_value
     where id = m.product_id;
  end loop;
  delete from public.stock_movements where organization_id = p_org and id = any(p_ids);
end $$;

revoke all on function private.undo_stock_out(uuid, uuid[]) from public, anon, authenticated;
revoke all on function private.undo_stock_in(uuid, uuid[]) from public, anon, authenticated;

-- ---------- the one entry point ----------

/**
 * Cancels one record. p_kind: sale | purchase | payment | expense | transfer | stock_in.
 * p_id: the sale / purchase / expense id, any payment row of the payment, the transfer id,
 * or the stock movement id (opening stock or correction).
 */
create or replace function public.cancel_record(p_org uuid, p_kind text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid(); v_snap jsonb; v_ids uuid[]; v_amount numeric;
  s record; p record; x record; e record; m record; v_party uuid; v_name text;
begin
  if v_user is null then raise exception 'Not authenticated'; end if;

  if p_kind = 'sale' then
    perform private.require_perm(p_org, 'sales.write');
    select * into s from public.sales where id = p_id and organization_id = p_org for update;
    if not found then raise exception 'err.not_found'; end if;
    -- Payments made later (not with the sale itself) may also cover other sales: cancel those first.
    perform 1 from public.payments where sale_id = s.id and created_at <> s.created_at;
    if found then raise exception 'err.cancel_has_payments'; end if;
    select name into v_name from public.customers where id = s.customer_id;
    v_snap := jsonb_build_object('date', s.sale_date, 'amount', s.total_amount, 'party', v_name, 'opening', s.is_opening,
      'paid', (select coalesce(sum(amount), 0) from public.payments where sale_id = s.id),
      'items', (select coalesce(jsonb_agg(jsonb_build_object('product', pr.name, 'qty', si.quantity, 'unit', pr.unit)), '[]'::jsonb)
                  from public.sale_items si join public.products pr on pr.id = si.product_id where si.sale_id = s.id));
    select array_agg(id) into v_ids from public.stock_movements where sale_id = s.id;
    if v_ids is not null then perform private.undo_stock_out(p_org, v_ids); end if;
    delete from public.payments where sale_id = s.id;
    delete from public.incomes where sale_id = s.id;
    delete from public.sales where id = s.id;

  elsif p_kind = 'purchase' then
    perform private.require_perm(p_org, 'purchases.write');
    select * into p from public.purchases where id = p_id and organization_id = p_org for update;
    if not found then raise exception 'err.not_found'; end if;
    perform 1 from public.payments where purchase_id = p.id and created_at <> p.created_at;
    if found then raise exception 'err.cancel_has_payments'; end if;
    select name into v_name from public.suppliers where id = p.supplier_id;
    v_snap := jsonb_build_object('date', p.purchase_date, 'amount', p.total_amount, 'party', v_name, 'opening', p.is_opening,
      'paid', (select coalesce(sum(amount), 0) from public.payments where purchase_id = p.id),
      'items', (select coalesce(jsonb_agg(jsonb_build_object('product', pr.name, 'qty', pi.quantity, 'unit', pr.unit)), '[]'::jsonb)
                  from public.purchase_items pi join public.products pr on pr.id = pi.product_id where pi.purchase_id = p.id));
    select array_agg(id) into v_ids from public.stock_movements where purchase_id = p.id;
    if v_ids is not null then perform private.undo_stock_in(p_org, v_ids); end if;
    delete from public.payments where purchase_id = p.id;
    delete from public.purchases where id = p.id;

  elsif p_kind = 'payment' then
    select * into x from public.payments where id = p_id and organization_id = p_org;
    if not found then raise exception 'err.not_found'; end if;
    if x.kind = 'customer_receipt' then
      if not (private.has_permission(p_org, 'sales.write') or private.has_permission(p_org, 'finance.write')) then raise exception 'Not allowed'; end if;
      select customer_id into v_party from public.sales where id = x.sale_id;
      -- A walk-in sale is always paid in full: cancel the sale instead.
      if v_party is null then raise exception 'err.cancel_walkin_payment'; end if;
      select name into v_name from public.customers where id = v_party;
      -- One lump-sum payment is stored as one row per settled sale: cancel all of them together.
      select array_agg(y.id), sum(y.amount) into v_ids, v_amount from public.payments y join public.sales sa on sa.id = y.sale_id
       where y.organization_id = p_org and y.kind = x.kind and y.created_at = x.created_at and y.paid_on = x.paid_on
         and y.method = x.method and y.notes is not distinct from x.notes and y.created_by is not distinct from x.created_by
         and sa.customer_id = v_party;
    else
      perform private.require_perm(p_org, 'finance.write');
      select supplier_id into v_party from public.purchases where id = x.purchase_id;
      select name into v_name from public.suppliers where id = v_party;
      select array_agg(y.id), sum(y.amount) into v_ids, v_amount from public.payments y join public.purchases pu on pu.id = y.purchase_id
       where y.organization_id = p_org and y.kind = x.kind and y.created_at = x.created_at and y.paid_on = x.paid_on
         and y.method = x.method and y.notes is not distinct from x.notes and y.created_by is not distinct from x.created_by
         and pu.supplier_id = v_party;
    end if;
    v_snap := jsonb_build_object('date', x.paid_on, 'amount', v_amount, 'party', v_name, 'direction', x.kind, 'method', x.method,
                                 'documents', coalesce(array_length(v_ids, 1), 0));
    delete from public.payments where id = any(v_ids);

  elsif p_kind = 'expense' then
    select * into e from public.expenses where id = p_id and organization_id = p_org for update;
    if not found then raise exception 'err.not_found'; end if;
    perform private.require_perm(p_org, case when e.source_type = 'manual' then 'finance.write' else 'inventory.write' end);
    v_snap := jsonb_build_object('date', e.expense_date, 'amount', e.amount, 'category', e.category, 'source', e.source_type,
      'description', e.description,
      'items', (select coalesce(jsonb_agg(jsonb_build_object('product', pr.name, 'qty', -sm.quantity, 'unit', pr.unit)), '[]'::jsonb)
                  from public.stock_movements sm join public.products pr on pr.id = sm.product_id where sm.expense_id = e.id));
    if e.source_type in ('consumption', 'write_off') then
      select array_agg(id) into v_ids from public.stock_movements where expense_id = e.id;
      if v_ids is not null then perform private.undo_stock_out(p_org, v_ids); end if;
    elsif e.source_type <> 'manual' then
      raise exception 'err.not_allowed';
    end if;
    delete from public.expenses where id = e.id;

  elsif p_kind = 'transfer' then
    perform private.require_perm(p_org, 'inventory.write');
    perform 1 from public.products where organization_id = p_org
       and id in (select product_id from public.stock_movements where transfer_id = p_id and organization_id = p_org) order by id for update;
    select array_agg(id) into v_ids from public.stock_movements where transfer_id = p_id and organization_id = p_org;
    if v_ids is null then raise exception 'err.not_found'; end if;
    -- The moved stock must still be in the receiving warehouse.
    for m in select * from public.stock_movements where id = any(v_ids) and movement_type = 'transfer_in' loop
      update public.stock_batches set qty_on_hand = qty_on_hand - m.quantity where id = m.batch_id and qty_on_hand >= m.quantity;
      if not found then raise exception 'err.cancel_stock_used'; end if;
    end loop;
    for m in select * from public.stock_movements where id = any(v_ids) and movement_type = 'transfer_out' loop
      update public.stock_batches set qty_on_hand = qty_on_hand - m.quantity where id = m.batch_id;
    end loop;
    select jsonb_build_object('date', min(sm.movement_date), 'product', min(pr.name), 'unit', min(pr.unit),
             'qty', sum(sm.quantity) filter (where sm.movement_type = 'transfer_in'),
             'from', min(wf.name) filter (where sm.movement_type = 'transfer_out'), 'to', min(wf.name) filter (where sm.movement_type = 'transfer_in'))
      into v_snap
      from public.stock_movements sm join public.products pr on pr.id = sm.product_id join public.warehouses wf on wf.id = sm.warehouse_id
     where sm.id = any(v_ids);
    delete from public.stock_movements where id = any(v_ids);

  elsif p_kind = 'stock_in' then
    perform private.require_perm(p_org, 'inventory.write');
    select * into m from public.stock_movements where id = p_id and organization_id = p_org;
    if not found or m.movement_type not in ('opening', 'adjustment_in') or m.purchase_id is not null then raise exception 'err.not_found'; end if;
    -- Harvests are posted as corrections into an "H-<date>" batch; those are managed from the crops page.
    perform 1 from public.harvests h where h.organization_id = p_org and h.batch_id = m.batch_id and h.posted_to_stock;
    if found then raise exception 'err.cancel_harvest'; end if;
    select jsonb_build_object('date', m.movement_date, 'product', pr.name, 'unit', pr.unit, 'qty', m.quantity, 'amount', m.total_value,
                              'type', m.movement_type, 'warehouse', w.name)
      into v_snap from public.products pr, public.warehouses w where pr.id = m.product_id and w.id = m.warehouse_id;
    perform private.undo_stock_in(p_org, array[m.id]);

  else
    raise exception 'err.generic';
  end if;

  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, p_kind || '.cancelled', p_kind, p_id,
          v_snap || jsonb_build_object('by', (select full_name from public.profiles where id = v_user)));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.cancel_record(uuid, text, uuid) from public, anon;
grant execute on function public.cancel_record(uuid, text, uuid) to authenticated;

/** Recent cancellations of the given kinds that the signed-in user may see. */
create or replace function public.cancellation_history(p_org uuid, p_kinds text[], p_limit int default 20)
returns table (id bigint, kind text, record_id uuid, cancelled_at timestamptz, details jsonb)
language sql stable security definer set search_path = '' as $$
  select a.id, a.table_name, a.record_id, a.created_at, a.metadata
    from public.audit_logs a
   where a.organization_id = p_org and a.action like '%.cancelled' and a.table_name = any(p_kinds)
     and case a.table_name
           when 'sale' then private.has_permission(p_org, 'sales.read')
           when 'purchase' then private.has_permission(p_org, 'purchases.read')
           when 'payment' then private.has_permission(p_org, 'finance.read') or private.has_permission(p_org, 'sales.read') or private.has_permission(p_org, 'purchases.read')
           when 'expense' then private.has_permission(p_org, 'finance.read')
           else private.has_permission(p_org, 'inventory.read')
         end
   order by a.created_at desc
   limit least(greatest(coalesce(p_limit, 20), 1), 100)
$$;
revoke all on function public.cancellation_history(uuid, text[], int) from public, anon;
grant execute on function public.cancellation_history(uuid, text[], int) to authenticated;
