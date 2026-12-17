-- Income and Payments modules.
-- 1) Income gets a category: sale income is always 'sales'; manual income is a subsidy, service, rent or other.
-- 2) Manual ("other") income now counts in net profit and is exposed as total_income in monthly_report.

alter table public.incomes add column category text not null default 'other'
  check (category in ('sales', 'subsidy', 'service', 'rent', 'other'));
update public.incomes set category = 'sales' where source_type = 'sale';
-- incomes uses column-level grants; members with finance.write may set the category of manual rows (RLS unchanged).
grant insert (category), update (category) on public.incomes to authenticated;

-- Sale income rows are written by the sale functions; set their category here so those functions stay unchanged.
create or replace function private.income_category()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.source_type = 'sale' then new.category := 'sales';
  elsif new.category = 'sales' then raise exception 'err.out_of_range';
  end if;
  return new;
end $$;
create trigger incomes_category before insert or update on public.incomes
  for each row execute function private.income_category();

create or replace function public.monthly_report(p_org uuid, p_month date)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_start date := date_trunc('month', p_month)::date;
  v_end date := (date_trunc('month', p_month) + interval '1 month')::date;
  v_open numeric; v_open_reg numeric; v_adj numeric; v_purch numeric; v_cons numeric; v_wo numeric; v_cogs numeric; v_close numeric; v_close_direct numeric;
  v_rev numeric; v_other_inc numeric; v_exp_total numeric; v_exp_cat jsonb; v_cash_in numeric; v_cash_out numeric;
  v_debt numeric; v_recv numeric; v_debts jsonb; v_inc_cat jsonb;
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
  select coalesce(jsonb_object_agg(category, total), '{}'::jsonb) into v_inc_cat
    from (select category, sum(amount) as total from public.incomes
           where organization_id = p_org and income_date >= v_start and income_date < v_end group by category) c;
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
    'total_income', v_rev + v_other_inc,
    'income_by_category', v_inc_cat,
    'expenses_total', v_exp_total,
    'expenses_by_category', v_exp_cat,
    'gross_profit', v_rev - v_cogs,
    'net_operating_profit', v_rev + v_other_inc - v_cogs - v_exp_total,
    'cash_inflows', v_cash_in,
    'cash_outflows', v_cash_out,
    'net_cash', v_cash_in - v_cash_out,
    'supplier_debt_outstanding', v_debt,
    'customer_receivable_outstanding', v_recv,
    'supplier_debts', v_debts
  );
end $function$;
