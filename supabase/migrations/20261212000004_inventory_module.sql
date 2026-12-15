-- ============ Inventory module additions ============
alter type public.movement_type add value if not exists 'transfer_out';
alter type public.movement_type add value if not exists 'transfer_in';
alter type public.movement_type add value if not exists 'adjustment_in';

alter table public.stock_movements add column transfer_id uuid;
create index on public.stock_movements (organization_id, transfer_id) where transfer_id is not null;

-- duplicate-submission protection: one key per user action, unique per organization
create table public.request_keys (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  key uuid not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, key)
);
alter table public.request_keys enable row level security;
grant select (organization_id, key), insert (organization_id, key), delete on public.request_keys to authenticated;
create policy request_keys_sel on public.request_keys for select to authenticated using (private.is_org_member(organization_id));
create policy request_keys_ins on public.request_keys for insert to authenticated with check (private.is_org_member(organization_id));
create policy request_keys_del on public.request_keys for delete to authenticated using (private.is_org_member(organization_id));

-- ---------- transfer between warehouses (value-neutral, FEFO, atomic) ----------
create function public.transfer_stock(
  p_org uuid, p_product uuid, p_from uuid, p_to uuid, p_batch uuid, p_qty numeric, p_date date, p_notes text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid; v_tid uuid := gen_random_uuid(); v_pq numeric; v_pv numeric; v_avail numeric;
  v_rem numeric := p_qty; r record; v_take numeric; v_cost numeric; v_dest uuid; v_dexp date;
begin
  v_user := private.require_perm(p_org, 'inventory.write');
  if p_qty is null or p_qty <= 0 then raise exception 'Quantity must be positive'; end if;
  if p_date is null then raise exception 'Date is required'; end if;
  if p_from = p_to then raise exception 'Choose two different warehouses'; end if;
  select qty_on_hand, inventory_value into v_pq, v_pv from public.products where id = p_product and organization_id = p_org for update;
  if not found then raise exception 'Product not found'; end if;
  perform 1 from public.warehouses where id = p_from and organization_id = p_org;
  if not found then raise exception 'Warehouse not found'; end if;
  perform 1 from public.warehouses where id = p_to and organization_id = p_org;
  if not found then raise exception 'Warehouse not found'; end if;

  if p_batch is not null then
    select qty_on_hand into v_avail from public.stock_batches
     where id = p_batch and organization_id = p_org and product_id = p_product and warehouse_id = p_from;
    if not found then raise exception 'Batch not found'; end if;
  else
    select coalesce(sum(qty_on_hand), 0) into v_avail from public.stock_batches
     where organization_id = p_org and product_id = p_product and warehouse_id = p_from;
  end if;
  if v_avail < p_qty then raise exception 'Insufficient stock'; end if;

  for r in select id, batch_no, expiry_date, qty_on_hand from public.stock_batches
            where organization_id = p_org and product_id = p_product and warehouse_id = p_from
              and qty_on_hand > 0 and (p_batch is null or id = p_batch)
            order by expiry_date nulls last, created_at, id for update
  loop
    exit when v_rem <= 0;
    v_take := least(r.qty_on_hand, v_rem);
    v_cost := round(v_take * v_pv / v_pq, 4);
    update public.stock_batches set qty_on_hand = qty_on_hand - v_take where id = r.id;

    select id, expiry_date into v_dest, v_dexp from public.stock_batches
     where organization_id = p_org and product_id = p_product and warehouse_id = p_to and batch_no = r.batch_no for update;
    if v_dest is null then
      insert into public.stock_batches (organization_id, product_id, warehouse_id, batch_no, expiry_date, qty_on_hand)
      values (p_org, p_product, p_to, r.batch_no, r.expiry_date, v_take) returning id into v_dest;
    else
      if r.expiry_date is not null and v_dexp is not null and r.expiry_date <> v_dexp then raise exception 'Batch expiry date mismatch'; end if;
      update public.stock_batches set qty_on_hand = qty_on_hand + v_take, expiry_date = coalesce(expiry_date, r.expiry_date) where id = v_dest;
    end if;

    insert into public.stock_movements (organization_id, product_id, warehouse_id, batch_id, movement_type, quantity, unit_cost,
      total_value, movement_date, notes, transfer_id, created_by)
    values (p_org, p_product, p_from, r.id, 'transfer_out', -v_take, round(v_cost / v_take, 6), -v_cost, p_date, p_notes, v_tid, v_user),
           (p_org, p_product, p_to, v_dest, 'transfer_in', v_take, round(v_cost / v_take, 6), v_cost, p_date, p_notes, v_tid, v_user);
    v_rem := v_rem - v_take;
  end loop;

  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'stock.transfer', 'stock_movements', v_tid, jsonb_build_object('product', p_product, 'from', p_from, 'to', p_to, 'qty', p_qty));
  return v_tid;
end $$;

-- ---------- stock adjustment: increase (decrease = write_off via record_stock_out) ----------
create function public.record_adjustment_in(
  p_org uuid, p_product uuid, p_warehouse uuid, p_qty numeric, p_unit_cost numeric,
  p_batch_no text, p_expiry date, p_date date, p_notes text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_batch uuid; v_cost numeric := p_unit_cost; v_pq numeric; v_pv numeric;
begin
  v_user := private.require_perm(p_org, 'inventory.write');
  if v_cost is null then
    select qty_on_hand, inventory_value into v_pq, v_pv from public.products where id = p_product and organization_id = p_org;
    if not found then raise exception 'Product not found'; end if;
    v_cost := case when v_pq > 0 then round(v_pv / v_pq, 6) else 0 end;
  end if;
  v_batch := private.apply_stock_in(p_org, p_product, p_warehouse, p_qty, v_cost, p_batch_no, p_expiry, 'adjustment_in', p_date, null, p_notes, v_user);
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'stock.adjustment_in', 'stock_batches', v_batch, jsonb_build_object('product', p_product, 'qty', p_qty, 'unit_cost', v_cost));
  return v_batch;
end $$;

-- ---------- inventory trend (monthly closing value, stock in / out) ----------
create function public.inventory_trend(p_org uuid, p_months int default 6) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_n int := greatest(1, least(coalesce(p_months, 6), 24)); v jsonb;
begin
  perform private.require_perm(p_org, 'inventory.read');
  select coalesce(jsonb_agg(jsonb_build_object(
      'month', m::date,
      'closing_value', coalesce((select sum(total_value) from public.stock_movements where organization_id = p_org and movement_date < (m + interval '1 month')::date), 0),
      'stock_in', coalesce((select sum(total_value) from public.stock_movements where organization_id = p_org and movement_date >= m::date and movement_date < (m + interval '1 month')::date
                             and movement_type in ('opening', 'purchase_receipt', 'adjustment_in')), 0),
      'stock_out', coalesce((select -sum(total_value) from public.stock_movements where organization_id = p_org and movement_date >= m::date and movement_date < (m + interval '1 month')::date
                              and movement_type in ('consumption', 'sale', 'write_off')), 0)
    ) order by m), '[]'::jsonb)
  into v
  from generate_series(date_trunc('month', current_date) - ((v_n - 1) * interval '1 month'), date_trunc('month', current_date), interval '1 month') m;
  return v;
end $$;

revoke all on function public.transfer_stock(uuid,uuid,uuid,uuid,uuid,numeric,date,text) from public, anon;
revoke all on function public.record_adjustment_in(uuid,uuid,uuid,numeric,numeric,text,date,date,text) from public, anon;
revoke all on function public.inventory_trend(uuid,int) from public, anon;
grant execute on function public.transfer_stock(uuid,uuid,uuid,uuid,uuid,numeric,date,text) to authenticated;
grant execute on function public.record_adjustment_in(uuid,uuid,uuid,numeric,numeric,text,date,date,text) to authenticated;
grant execute on function public.inventory_trend(uuid,int) to authenticated;

-- ---------- monthly report: roll-forward now includes stock-adjustment increases ----------
create or replace function public.monthly_report(p_org uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_start date := date_trunc('month', p_month)::date;
  v_end date := (date_trunc('month', p_month) + interval '1 month')::date;
  v_open numeric; v_open_reg numeric; v_adj numeric; v_purch numeric; v_cons numeric; v_wo numeric; v_cogs numeric; v_close numeric; v_close_direct numeric;
  v_rev numeric; v_other_inc numeric; v_exp_total numeric; v_exp_cat jsonb; v_cash_in numeric; v_cash_out numeric;
  v_debt numeric; v_recv numeric; v_debts jsonb;
begin
  perform private.require_perm(p_org, 'reports.read');
  if p_month is null then raise exception 'Month is required'; end if;

  select coalesce(sum(total_value), 0) into v_open from public.stock_movements where organization_id = p_org and movement_date < v_start;
  select coalesce(sum(total_value) filter (where movement_type = 'opening'), 0),
         coalesce(sum(total_value) filter (where movement_type = 'adjustment_in'), 0),
         coalesce(sum(total_value) filter (where movement_type = 'purchase_receipt'), 0),
         coalesce(-sum(total_value) filter (where movement_type = 'consumption'), 0),
         coalesce(-sum(total_value) filter (where movement_type = 'write_off'), 0),
         coalesce(-sum(total_value) filter (where movement_type = 'sale'), 0)
    into v_open_reg, v_adj, v_purch, v_cons, v_wo, v_cogs
    from public.stock_movements where organization_id = p_org and movement_date >= v_start and movement_date < v_end;
  select coalesce(sum(total_value), 0) into v_close_direct from public.stock_movements where organization_id = p_org and movement_date < v_end;
  v_close := v_open + v_open_reg + v_adj + v_purch - v_cons - v_wo - v_cogs;

  select coalesce(sum(amount) filter (where source_type = 'sale'), 0), coalesce(sum(amount) filter (where source_type = 'manual'), 0)
    into v_rev, v_other_inc from public.incomes where organization_id = p_org and income_date >= v_start and income_date < v_end;
  select coalesce(sum(amount), 0) into v_exp_total from public.expenses where organization_id = p_org and expense_date >= v_start and expense_date < v_end;
  select coalesce(jsonb_object_agg(category, total), '{}'::jsonb) into v_exp_cat
    from (select category, sum(amount) as total from public.expenses
           where organization_id = p_org and expense_date >= v_start and expense_date < v_end group by category) c;

  select coalesce(sum(amount) filter (where kind = 'customer_receipt'), 0) into v_cash_in
    from public.payments where organization_id = p_org and paid_on >= v_start and paid_on < v_end;
  v_cash_in := v_cash_in + v_other_inc;
  select coalesce(sum(amount) filter (where kind = 'supplier_payment'), 0) into v_cash_out
    from public.payments where organization_id = p_org and paid_on >= v_start and paid_on < v_end;
  select v_cash_out + coalesce(sum(amount), 0) into v_cash_out
    from public.expenses where organization_id = p_org and cash_paid and expense_date >= v_start and expense_date < v_end;

  select coalesce(sum(total_amount), 0) into v_debt from public.purchases where organization_id = p_org and purchase_date < v_end;
  v_debt := v_debt - coalesce((select sum(amount) from public.payments where organization_id = p_org and kind = 'supplier_payment' and paid_on < v_end), 0);
  select coalesce(sum(total_amount), 0) into v_recv from public.sales where organization_id = p_org and sale_date < v_end;
  v_recv := v_recv - coalesce((select sum(amount) from public.payments where organization_id = p_org and kind = 'customer_receipt' and paid_on < v_end), 0);

  select coalesce(jsonb_agg(jsonb_build_object('supplier_id', supplier_id, 'name', name, 'outstanding', outstanding) order by outstanding desc), '[]'::jsonb)
    into v_debts
    from (select s.id as supplier_id, s.name,
                 coalesce((select sum(p.total_amount) from public.purchases p where p.supplier_id = s.id and p.purchase_date < v_end), 0)
               - coalesce((select sum(x.amount) from public.payments x join public.purchases p on p.id = x.purchase_id
                            where p.supplier_id = s.id and x.paid_on < v_end), 0) as outstanding
            from public.suppliers s where s.organization_id = p_org) d
   where outstanding > 0;

  return jsonb_build_object(
    'month', v_start,
    'opening_inventory_value', v_open,
    'opening_stock_registered', v_open_reg,
    'adjustments_in', v_adj,
    'purchases', v_purch,
    'consumption', v_cons,
    'write_offs', v_wo,
    'cogs', v_cogs,
    'closing_inventory_value', v_close,
    'closing_inventory_check', v_close = v_close_direct,
    'revenue', v_rev,
    'other_income', v_other_inc,
    'expenses_total', v_exp_total,
    'expenses_by_category', v_exp_cat,
    'gross_profit', v_rev - v_cogs,
    'net_operating_profit', v_rev - v_cogs - v_exp_total,
    'cash_inflows', v_cash_in,
    'cash_outflows', v_cash_out,
    'net_cash', v_cash_in - v_cash_out,
    'supplier_debt_outstanding', v_debt,
    'customer_receivable_outstanding', v_recv,
    'supplier_debts', v_debts
  );
end $$;
