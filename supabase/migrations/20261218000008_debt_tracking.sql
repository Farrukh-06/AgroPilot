-- Debt tracking (receivables from customers, payables to suppliers).
--   * sales.due_date: when a credit sale should be paid
--   * is_opening: debts carried over from before AgroPilot (no items, no stock, no revenue)
--   * receive_customer_payment / pay_supplier: one lump sum, settled against the oldest open debts first
--   * add_opening_debt: enter existing notebook debts
--   * customer_balances / supplier_balances: one row per contact with totals, open and overdue amounts

alter table public.sales add column if not exists due_date date;
alter table public.sales add column if not exists is_opening boolean not null default false;
alter table public.purchases add column if not exists is_opening boolean not null default false;
alter table public.sales drop constraint if exists sales_due_after_sale;
alter table public.sales add constraint sales_due_after_sale check (due_date is null or due_date >= sale_date);

create index if not exists payments_sale_idx on public.payments (sale_id) where sale_id is not null;
create index if not exists payments_purchase_idx on public.payments (purchase_id) where purchase_id is not null;
create index if not exists sales_customer_idx on public.sales (customer_id) where customer_id is not null;
create index if not exists purchases_supplier_idx on public.purchases (supplier_id);

-- Balances per document (new columns appended, existing ones unchanged).
create or replace view public.sale_balances with (security_invoker = true) as
select id, organization_id, customer_id, sale_date, total_amount, cogs_total,
       coalesce((select sum(x.amount) from public.payments x where x.sale_id = s.id), 0) as paid_amount,
       total_amount - coalesce((select sum(x.amount) from public.payments x where x.sale_id = s.id), 0) as outstanding_amount,
       due_date, is_opening
  from public.sales s;

create or replace view public.purchase_balances with (security_invoker = true) as
select id, organization_id, supplier_id, purchase_date, due_date, total_amount,
       coalesce((select sum(x.amount) from public.payments x where x.purchase_id = p.id), 0) as paid_amount,
       total_amount - coalesce((select sum(x.amount) from public.payments x where x.purchase_id = p.id), 0) as outstanding_amount,
       is_opening
  from public.purchases p;

-- Today in the organization's time zone (default Asia/Baku).
create or replace function private.org_today(p_org uuid)
returns date language sql stable security definer set search_path = '' as $$
  select (now() at time zone coalesce((select timezone from public.organization_settings where organization_id = p_org), 'Asia/Baku'))::date;
$$;
grant execute on function private.org_today(uuid) to authenticated;

create or replace view public.customer_balances with (security_invoker = true) as
select c.id, c.organization_id, c.name, c.phone, c.email, c.address, c.notes, c.created_at,
       coalesce(sum(b.total_amount), 0) as total_amount,
       coalesce(sum(b.paid_amount), 0) as paid_amount,
       coalesce(sum(b.outstanding_amount), 0) as outstanding_amount,
       coalesce(sum(b.outstanding_amount) filter (where b.outstanding_amount > 0 and b.due_date < private.org_today(c.organization_id)), 0) as overdue_amount,
       min(b.sale_date) filter (where b.outstanding_amount > 0) as oldest_open_date,
       min(b.due_date) filter (where b.outstanding_amount > 0) as next_due_date,
       count(b.id) filter (where b.outstanding_amount > 0) as open_count,
       (select max(x.paid_on) from public.payments x join public.sales s2 on s2.id = x.sale_id where s2.customer_id = c.id) as last_payment_on
  from public.customers c
  left join public.sale_balances b on b.customer_id = c.id
 group by c.id;

create or replace view public.supplier_balances with (security_invoker = true) as
select s.id, s.organization_id, s.name, s.phone, s.email, s.address, s.notes, s.created_at,
       coalesce(sum(b.total_amount), 0) as total_amount,
       coalesce(sum(b.paid_amount), 0) as paid_amount,
       coalesce(sum(b.outstanding_amount), 0) as outstanding_amount,
       coalesce(sum(b.outstanding_amount) filter (where b.outstanding_amount > 0 and b.due_date < private.org_today(s.organization_id)), 0) as overdue_amount,
       min(b.purchase_date) filter (where b.outstanding_amount > 0) as oldest_open_date,
       min(b.due_date) filter (where b.outstanding_amount > 0) as next_due_date,
       count(b.id) filter (where b.outstanding_amount > 0) as open_count,
       (select max(x.paid_on) from public.payments x join public.purchases p2 on p2.id = x.purchase_id where p2.supplier_id = s.id) as last_payment_on
  from public.suppliers s
  left join public.purchase_balances b on b.supplier_id = s.id
 group by s.id;

grant select on public.sale_balances, public.purchase_balances, public.customer_balances, public.supplier_balances to authenticated;
revoke all on public.customer_balances, public.supplier_balances from anon;

-- create_sale: optional due date; a sale that is not fully paid must name the customer who owes it.
drop function if exists public.create_sale(uuid, uuid, date, jsonb, numeric, public.payment_method, text);
create function public.create_sale(p_org uuid, p_customer uuid, p_date date, p_items jsonb, p_paid numeric default 0,
  p_method public.payment_method default 'cash', p_notes text default null, p_due date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid; v_id uuid := gen_random_uuid(); v_total numeric(18,4) := 0; v_cogs numeric(18,4) := 0; it jsonb;
  v_q numeric; v_p numeric; v_prod uuid; v_wh uuid; v_cost numeric; v_line numeric(18,4);
begin
  v_user := private.require_perm(p_org, 'sales.write');
  if p_date is null then raise exception 'Date is required'; end if;
  if p_due is not null and p_due < p_date then raise exception 'Due date before sale date'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one item'; end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'Too many items'; end if;
  if p_paid is null or p_paid < 0 then raise exception 'Invalid paid amount'; end if;
  if p_customer is not null then
    perform 1 from public.customers where id = p_customer and organization_id = p_org;
    if not found then raise exception 'Customer not found'; end if;
  end if;

  insert into public.sales (id, organization_id, customer_id, sale_date, due_date, notes, created_by)
  values (v_id, p_org, p_customer, p_date, p_due, p_notes, v_user);

  for it in select * from jsonb_array_elements(p_items) loop
    v_prod := (it->>'product_id')::uuid; v_wh := (it->>'warehouse_id')::uuid;
    v_q := (it->>'quantity')::numeric; v_p := (it->>'unit_price')::numeric;
    if v_p is null or v_p < 0 then raise exception 'Unit price must be zero or positive'; end if;
    v_cost := private.apply_stock_out(p_org, v_prod, v_wh, nullif(it->>'batch_id', '')::uuid, v_q, 'sale', p_date, v_id, null, null, p_notes, v_user);
    v_line := round(v_q * v_p, 4);
    insert into public.sale_items (organization_id, sale_id, product_id, warehouse_id, quantity, unit_price, line_total, line_cogs)
    values (p_org, v_id, v_prod, v_wh, v_q, v_p, v_line, v_cost);
    v_total := v_total + v_line; v_cogs := v_cogs + v_cost;
  end loop;

  if p_paid > v_total then raise exception 'Paid amount exceeds total'; end if;
  if p_paid < v_total and p_customer is null then raise exception 'Credit sale needs a customer'; end if;
  update public.sales set total_amount = v_total, cogs_total = v_cogs where id = v_id;
  insert into public.incomes (organization_id, source_type, sale_id, amount, income_date, description, created_by)
  values (p_org, 'sale', v_id, v_total, p_date, p_notes, v_user);
  if p_paid > 0 then
    insert into public.payments (organization_id, kind, sale_id, amount, paid_on, method, created_by)
    values (p_org, 'customer_receipt', v_id, p_paid, p_date, p_method, v_user);
  end if;
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'sale.created', 'sales', v_id, jsonb_build_object('total', v_total, 'cogs', v_cogs, 'paid', p_paid));
  return jsonb_build_object('id', v_id, 'total', v_total, 'cogs', v_cogs);
end $$;
revoke execute on function public.create_sale(uuid, uuid, date, jsonb, numeric, public.payment_method, text, date) from public, anon;
grant execute on function public.create_sale(uuid, uuid, date, jsonb, numeric, public.payment_method, text, date) to authenticated;

-- Debts from before AgroPilot: a document without items (no stock movement, no revenue).
create or replace function public.add_opening_debt(p_org uuid, p_party_kind text, p_party uuid, p_amount numeric,
  p_date date, p_due date default null, p_notes text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_id uuid;
begin
  if p_party_kind not in ('customer', 'supplier') then raise exception 'Invalid party'; end if;
  v_user := private.require_perm(p_org, case when p_party_kind = 'customer' then 'sales.write' else 'purchases.write' end);
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be positive'; end if;
  if p_date is null then raise exception 'Date is required'; end if;
  if p_due is not null and p_due < p_date then raise exception 'Due date before sale date'; end if;
  if p_party_kind = 'customer' then
    perform 1 from public.customers where id = p_party and organization_id = p_org;
    if not found then raise exception 'Customer not found'; end if;
    insert into public.sales (organization_id, customer_id, sale_date, due_date, total_amount, cogs_total, notes, is_opening, created_by)
    values (p_org, p_party, p_date, p_due, round(p_amount, 4), 0, coalesce(nullif(trim(p_notes), ''), 'Əvvəlki borc'), true, v_user)
    returning id into v_id;
  else
    perform 1 from public.suppliers where id = p_party and organization_id = p_org;
    if not found then raise exception 'Supplier not found'; end if;
    insert into public.purchases (organization_id, supplier_id, purchase_date, due_date, total_amount, notes, is_opening, created_by)
    values (p_org, p_party, p_date, p_due, round(p_amount, 4), coalesce(nullif(trim(p_notes), ''), 'Əvvəlki borc'), true, v_user)
    returning id into v_id;
  end if;
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'debt.opening_added', case when p_party_kind = 'customer' then 'sales' else 'purchases' end, v_id,
          jsonb_build_object('party', p_party, 'amount', p_amount));
  return v_id;
end $$;

-- One payment from a customer, settled against their oldest open debts first.
create or replace function public.receive_customer_payment(p_org uuid, p_customer uuid, p_amount numeric, p_date date,
  p_method public.payment_method default 'cash', p_notes text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_left numeric(18,4) := round(p_amount, 4); v_open numeric; r record; v_part numeric; v_n int := 0;
begin
  if v_user is null then raise exception 'Not authenticated'; end if;
  if not (private.has_permission(p_org, 'sales.write') or private.has_permission(p_org, 'finance.write')) then raise exception 'Not allowed'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be positive'; end if;
  if p_date is null then raise exception 'Date is required'; end if;
  perform 1 from public.customers where id = p_customer and organization_id = p_org for update;
  if not found then raise exception 'Customer not found'; end if;

  select coalesce(sum(b.outstanding_amount), 0) into v_open from public.sale_balances b
   where b.organization_id = p_org and b.customer_id = p_customer and b.outstanding_amount > 0;
  if v_left > v_open then raise exception 'Payment exceeds outstanding amount'; end if;

  for r in select b.id, b.outstanding_amount from public.sale_balances b
            where b.organization_id = p_org and b.customer_id = p_customer and b.outstanding_amount > 0
            order by coalesce(b.due_date, b.sale_date), b.sale_date, b.id loop
    exit when v_left <= 0;
    v_part := least(v_left, r.outstanding_amount);
    insert into public.payments (organization_id, kind, sale_id, amount, paid_on, method, notes, created_by)
    values (p_org, 'customer_receipt', r.id, v_part, p_date, p_method, nullif(trim(p_notes), ''), v_user);
    v_left := v_left - v_part; v_n := v_n + 1;
  end loop;

  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'payment.customer_received', 'customers', p_customer, jsonb_build_object('amount', p_amount, 'documents', v_n));
  return jsonb_build_object('documents', v_n, 'remaining_debt', v_open - p_amount);
end $$;

-- One payment to a supplier, settled against the oldest open purchases first.
create or replace function public.pay_supplier(p_org uuid, p_supplier uuid, p_amount numeric, p_date date,
  p_method public.payment_method default 'cash', p_notes text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_left numeric(18,4) := round(p_amount, 4); v_open numeric; r record; v_part numeric; v_n int := 0;
begin
  v_user := private.require_perm(p_org, 'finance.write');
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be positive'; end if;
  if p_date is null then raise exception 'Date is required'; end if;
  perform 1 from public.suppliers where id = p_supplier and organization_id = p_org for update;
  if not found then raise exception 'Supplier not found'; end if;

  select coalesce(sum(b.outstanding_amount), 0) into v_open from public.purchase_balances b
   where b.organization_id = p_org and b.supplier_id = p_supplier and b.outstanding_amount > 0;
  if v_left > v_open then raise exception 'Payment exceeds outstanding amount'; end if;

  for r in select b.id, b.outstanding_amount from public.purchase_balances b
            where b.organization_id = p_org and b.supplier_id = p_supplier and b.outstanding_amount > 0
            order by coalesce(b.due_date, b.purchase_date), b.purchase_date, b.id loop
    exit when v_left <= 0;
    v_part := least(v_left, r.outstanding_amount);
    insert into public.payments (organization_id, kind, purchase_id, amount, paid_on, method, notes, created_by)
    values (p_org, 'supplier_payment', r.id, v_part, p_date, p_method, nullif(trim(p_notes), ''), v_user);
    v_left := v_left - v_part; v_n := v_n + 1;
  end loop;

  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'payment.supplier_paid', 'suppliers', p_supplier, jsonb_build_object('amount', p_amount, 'documents', v_n));
  return jsonb_build_object('documents', v_n, 'remaining_debt', v_open - p_amount);
end $$;

revoke execute on function public.add_opening_debt(uuid, text, uuid, numeric, date, date, text) from public, anon;
revoke execute on function public.receive_customer_payment(uuid, uuid, numeric, date, public.payment_method, text) from public, anon;
revoke execute on function public.pay_supplier(uuid, uuid, numeric, date, public.payment_method, text) from public, anon;
grant execute on function public.add_opening_debt(uuid, text, uuid, numeric, date, date, text) to authenticated;
grant execute on function public.receive_customer_payment(uuid, uuid, numeric, date, public.payment_method, text) to authenticated;
grant execute on function public.pay_supplier(uuid, uuid, numeric, date, public.payment_method, text) to authenticated;
