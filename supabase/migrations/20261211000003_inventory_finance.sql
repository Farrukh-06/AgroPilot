-- ============ Inventory & Finance ============
alter table public.profiles add column locale text check (locale in ('en','az','ru'));
grant update (locale) on public.profiles to authenticated;

create type public.product_kind as enum ('input','produce','other');
create type public.movement_type as enum ('opening','purchase_receipt','consumption','sale','write_off');
create type public.expense_category as enum
  ('production_inputs','production_other','salaries','utilities','rent','transportation','maintenance','other','inventory_loss');
create type public.cost_center_type as enum ('greenhouse','farm','production_cycle','general');
create type public.payment_kind as enum ('supplier_payment','customer_receipt');
create type public.payment_method as enum ('cash','bank','other');

-- ---------- master data ----------
create table public.product_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (organization_id, name), unique (organization_id, id)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  category_id uuid,
  name text not null check (char_length(name) between 1 and 120),
  sku text check (char_length(sku) <= 60),
  unit text not null check (char_length(unit) between 1 and 16),
  kind public.product_kind not null default 'input',
  min_stock numeric(14,3) not null default 0 check (min_stock >= 0),
  qty_on_hand numeric(14,3) not null default 0 check (qty_on_hand >= 0),
  inventory_value numeric(18,4) not null default 0 check (inventory_value >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, category_id) references public.product_categories (organization_id, id),
  check (qty_on_hand > 0 or inventory_value = 0)
);
create unique index products_sku_uq on public.products (organization_id, lower(sku)) where sku is not null;
create index on public.products (organization_id, name);
create trigger products_updated before update on public.products for each row execute function private.set_updated_at();

create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  location text check (char_length(location) <= 200),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, name), unique (organization_id, id)
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  phone text check (char_length(phone) <= 40), email text check (char_length(email) <= 254),
  address text check (char_length(address) <= 300), notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.customers (like public.suppliers including all);
alter table public.customers add foreign key (organization_id) references public.organizations(id) on delete cascade;

create table public.cost_centers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  type public.cost_center_type not null default 'general',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, name), unique (organization_id, id)
);

create table public.stock_batches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null, warehouse_id uuid not null,
  batch_no text not null check (char_length(batch_no) between 1 and 60),
  expiry_date date,
  qty_on_hand numeric(14,3) not null default 0 check (qty_on_hand >= 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, product_id, warehouse_id, batch_no),
  foreign key (organization_id, product_id) references public.products (organization_id, id),
  foreign key (organization_id, warehouse_id) references public.warehouses (organization_id, id)
);
create index on public.stock_batches (organization_id, expiry_date);
create trigger batches_updated before update on public.stock_batches for each row execute function private.set_updated_at();

-- ---------- purchases / sales / finance ----------
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  supplier_id uuid not null,
  purchase_date date not null, due_date date,
  total_amount numeric(18,4) not null default 0 check (total_amount >= 0),
  notes text check (char_length(notes) <= 1000),
  created_by uuid, created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, supplier_id) references public.suppliers (organization_id, id)
);
create index on public.purchases (organization_id, purchase_date);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid,
  sale_date date not null,
  total_amount numeric(18,4) not null default 0 check (total_amount >= 0),
  cogs_total numeric(18,4) not null default 0 check (cogs_total >= 0),
  notes text check (char_length(notes) <= 1000),
  created_by uuid, created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, customer_id) references public.customers (organization_id, id)
);
create index on public.sales (organization_id, sale_date);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  category public.expense_category not null,
  amount numeric(18,4) not null,
  expense_date date not null,
  description text check (char_length(description) <= 500),
  cost_center_id uuid,
  source_type text not null default 'manual' check (source_type in ('manual','consumption','write_off')),
  cash_paid boolean not null default true,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, cost_center_id) references public.cost_centers (organization_id, id),
  check (amount > 0 or (source_type <> 'manual' and amount = 0)),
  check (source_type = 'manual' or cash_paid = false)
);
create index on public.expenses (organization_id, expense_date);

create table public.incomes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  source_type text not null default 'manual' check (source_type in ('manual','sale')),
  sale_id uuid,
  amount numeric(18,4) not null,
  income_date date not null,
  description text check (char_length(description) <= 500),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, sale_id) references public.sales (organization_id, id),
  check ((source_type = 'sale') = (sale_id is not null)),
  check (amount > 0 or (source_type = 'sale' and amount = 0))
);
create unique index incomes_sale_uq on public.incomes (sale_id) where sale_id is not null;
create index on public.incomes (organization_id, income_date);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind public.payment_kind not null,
  purchase_id uuid, sale_id uuid,
  amount numeric(18,4) not null check (amount > 0),
  paid_on date not null,
  method public.payment_method not null default 'cash',
  notes text check (char_length(notes) <= 500),
  created_by uuid, created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, purchase_id) references public.purchases (organization_id, id),
  foreign key (organization_id, sale_id) references public.sales (organization_id, id),
  check ((kind = 'supplier_payment' and purchase_id is not null and sale_id is null)
      or (kind = 'customer_receipt' and sale_id is not null and purchase_id is null))
);
create index on public.payments (organization_id, paid_on);

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  purchase_id uuid not null, product_id uuid not null, warehouse_id uuid not null, batch_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_cost numeric(18,6) not null check (unit_cost >= 0),
  line_total numeric(18,4) not null check (line_total >= 0),
  foreign key (organization_id, purchase_id) references public.purchases (organization_id, id) on delete cascade,
  foreign key (organization_id, product_id) references public.products (organization_id, id),
  foreign key (organization_id, warehouse_id) references public.warehouses (organization_id, id),
  foreign key (organization_id, batch_id) references public.stock_batches (organization_id, id)
);
create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  sale_id uuid not null, product_id uuid not null, warehouse_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price numeric(18,4) not null check (unit_price >= 0),
  line_total numeric(18,4) not null check (line_total >= 0),
  line_cogs numeric(18,4) not null check (line_cogs >= 0),
  foreign key (organization_id, sale_id) references public.sales (organization_id, id) on delete cascade,
  foreign key (organization_id, product_id) references public.products (organization_id, id),
  foreign key (organization_id, warehouse_id) references public.warehouses (organization_id, id)
);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null, warehouse_id uuid not null, batch_id uuid not null,
  movement_type public.movement_type not null,
  quantity numeric(14,3) not null check (quantity <> 0),
  unit_cost numeric(18,6) not null check (unit_cost >= 0),
  total_value numeric(18,4) not null,
  movement_date date not null,
  purchase_id uuid, sale_id uuid, expense_id uuid, cost_center_id uuid,
  notes text check (char_length(notes) <= 1000),
  created_by uuid, created_at timestamptz not null default now(),
  foreign key (organization_id, product_id) references public.products (organization_id, id),
  foreign key (organization_id, warehouse_id) references public.warehouses (organization_id, id),
  foreign key (organization_id, batch_id) references public.stock_batches (organization_id, id),
  foreign key (organization_id, purchase_id) references public.purchases (organization_id, id),
  foreign key (organization_id, sale_id) references public.sales (organization_id, id),
  foreign key (organization_id, expense_id) references public.expenses (organization_id, id) deferrable initially deferred,
  foreign key (organization_id, cost_center_id) references public.cost_centers (organization_id, id),
  check ((quantity > 0 and total_value >= 0) or (quantity < 0 and total_value <= 0))
);
create index on public.stock_movements (organization_id, movement_date);
create index on public.stock_movements (organization_id, product_id);

create function private.block_update() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'Stock movements are immutable'; end $$;
create trigger stock_movements_immutable before update on public.stock_movements
  for each row execute function private.block_update();

create function private.audit_row() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (old.organization_id, auth.uid(), tg_table_name || '.' || lower(tg_op), tg_table_name, old.id, to_jsonb(old));
  return coalesce(new, old);
end $$;
create trigger expenses_audit after update or delete on public.expenses
  for each row when (old.source_type = 'manual') execute function private.audit_row();
create trigger incomes_audit after update or delete on public.incomes
  for each row when (old.source_type = 'manual') execute function private.audit_row();

-- ---------- RLS: reads ----------
do $$
declare t record;
begin
  for t in select * from (values
    ('product_categories','inventory.read'),('products','inventory.read'),('warehouses','inventory.read'),
    ('stock_batches','inventory.read'),('stock_movements','inventory.read'),
    ('suppliers','contacts.read'),('customers','contacts.read'),
    ('purchases','purchases.read'),('purchase_items','purchases.read'),
    ('sales','sales.read'),('sale_items','sales.read'),('expenses','finance.read')
  ) v(tbl, perm) loop
    execute format('alter table public.%I enable row level security', t.tbl);
    execute format('grant select on public.%I to authenticated', t.tbl);
    execute format('create policy %I on public.%I for select to authenticated using (private.has_permission(organization_id, %L))',
                   t.tbl || '_select', t.tbl, t.perm);
  end loop;
end $$;

alter table public.cost_centers enable row level security;
alter table public.incomes enable row level security;
alter table public.payments enable row level security;
grant select on public.cost_centers, public.incomes, public.payments to authenticated;
create policy cost_centers_select on public.cost_centers for select to authenticated using (private.is_org_member(organization_id));
create policy incomes_select on public.incomes for select to authenticated
  using (private.has_permission(organization_id,'finance.read') or private.has_permission(organization_id,'sales.read'));
create policy payments_select on public.payments for select to authenticated
  using (private.has_permission(organization_id,'finance.read') or private.has_permission(organization_id,'purchases.read')
         or private.has_permission(organization_id,'sales.read'));

-- ---------- RLS: master-data writes (stock, purchases, sales, payments only via functions) ----------
grant insert (organization_id, name), update (name), delete on public.product_categories to authenticated;
create policy product_categories_ins on public.product_categories for insert to authenticated with check (private.has_permission(organization_id,'inventory.write'));
create policy product_categories_upd on public.product_categories for update to authenticated using (private.has_permission(organization_id,'inventory.write')) with check (private.has_permission(organization_id,'inventory.write'));
create policy product_categories_del on public.product_categories for delete to authenticated using (private.has_permission(organization_id,'inventory.write'));

grant insert (organization_id, category_id, name, sku, unit, kind, min_stock),
      update (category_id, name, sku, kind, min_stock, is_active) on public.products to authenticated;
create policy products_ins on public.products for insert to authenticated with check (private.has_permission(organization_id,'inventory.write'));
create policy products_upd on public.products for update to authenticated using (private.has_permission(organization_id,'inventory.write')) with check (private.has_permission(organization_id,'inventory.write'));

grant insert (organization_id, name, location), update (name, location, is_active) on public.warehouses to authenticated;
create policy warehouses_ins on public.warehouses for insert to authenticated with check (private.has_permission(organization_id,'inventory.write'));
create policy warehouses_upd on public.warehouses for update to authenticated using (private.has_permission(organization_id,'inventory.write')) with check (private.has_permission(organization_id,'inventory.write'));

grant insert (organization_id, name, phone, email, address, notes), update (name, phone, email, address, notes) on public.suppliers, public.customers to authenticated;
create policy suppliers_ins on public.suppliers for insert to authenticated with check (private.has_permission(organization_id,'contacts.write'));
create policy suppliers_upd on public.suppliers for update to authenticated using (private.has_permission(organization_id,'contacts.write')) with check (private.has_permission(organization_id,'contacts.write'));
create policy customers_ins on public.customers for insert to authenticated with check (private.has_permission(organization_id,'contacts.write'));
create policy customers_upd on public.customers for update to authenticated using (private.has_permission(organization_id,'contacts.write')) with check (private.has_permission(organization_id,'contacts.write'));

grant insert (organization_id, name, type), update (name, type, is_active) on public.cost_centers to authenticated;
create policy cost_centers_ins on public.cost_centers for insert to authenticated with check (private.has_permission(organization_id,'finance.write'));
create policy cost_centers_upd on public.cost_centers for update to authenticated using (private.has_permission(organization_id,'finance.write')) with check (private.has_permission(organization_id,'finance.write'));

grant insert (organization_id, category, amount, expense_date, description, cost_center_id),
      update (category, amount, expense_date, description, cost_center_id), delete on public.expenses to authenticated;
create policy expenses_ins on public.expenses for insert to authenticated
  with check (private.has_permission(organization_id,'finance.write') and source_type = 'manual' and category not in ('production_inputs','inventory_loss'));
create policy expenses_upd on public.expenses for update to authenticated
  using (source_type = 'manual' and private.has_permission(organization_id,'finance.write'))
  with check (source_type = 'manual' and private.has_permission(organization_id,'finance.write') and category not in ('production_inputs','inventory_loss'));
create policy expenses_del on public.expenses for delete to authenticated
  using (source_type = 'manual' and private.has_permission(organization_id,'finance.write'));

grant insert (organization_id, amount, income_date, description), update (amount, income_date, description), delete on public.incomes to authenticated;
create policy incomes_ins on public.incomes for insert to authenticated with check (private.has_permission(organization_id,'finance.write') and source_type = 'manual');
create policy incomes_upd on public.incomes for update to authenticated
  using (source_type = 'manual' and private.has_permission(organization_id,'finance.write'))
  with check (source_type = 'manual' and private.has_permission(organization_id,'finance.write'));
create policy incomes_del on public.incomes for delete to authenticated
  using (source_type = 'manual' and private.has_permission(organization_id,'finance.write'));

-- ---------- helpers ----------
create function private.require_perm(p_org uuid, p_perm text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'Not authenticated'; end if;
  if not private.has_permission(p_org, p_perm) then raise exception 'Not allowed'; end if;
  return v;
end $$;

create function private.apply_stock_in(
  p_org uuid, p_product uuid, p_warehouse uuid, p_qty numeric, p_unit_cost numeric,
  p_batch_no text, p_expiry date, p_type public.movement_type, p_date date,
  p_purchase uuid, p_notes text, p_user uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_batch uuid; v_exp date; v_value numeric(18,4);
  v_batch_no text := coalesce(nullif(trim(p_batch_no), ''), 'DEFAULT');
begin
  if p_qty is null or p_qty <= 0 then raise exception 'Quantity must be positive'; end if;
  if p_unit_cost is null or p_unit_cost < 0 then raise exception 'Unit cost must be zero or positive'; end if;
  if p_date is null then raise exception 'Date is required'; end if;
  perform 1 from public.products where id = p_product and organization_id = p_org for update;
  if not found then raise exception 'Product not found'; end if;
  perform 1 from public.warehouses where id = p_warehouse and organization_id = p_org;
  if not found then raise exception 'Warehouse not found'; end if;

  select id, expiry_date into v_batch, v_exp from public.stock_batches
   where organization_id = p_org and product_id = p_product and warehouse_id = p_warehouse and batch_no = v_batch_no for update;
  if v_batch is null then
    insert into public.stock_batches (organization_id, product_id, warehouse_id, batch_no, expiry_date, qty_on_hand)
    values (p_org, p_product, p_warehouse, v_batch_no, p_expiry, p_qty) returning id into v_batch;
  else
    if p_expiry is not null and v_exp is not null and p_expiry <> v_exp then raise exception 'Batch expiry date mismatch'; end if;
    update public.stock_batches set qty_on_hand = qty_on_hand + p_qty, expiry_date = coalesce(expiry_date, p_expiry) where id = v_batch;
  end if;

  v_value := round(p_qty * p_unit_cost, 4);
  update public.products set qty_on_hand = qty_on_hand + p_qty, inventory_value = inventory_value + v_value where id = p_product;
  insert into public.stock_movements (organization_id, product_id, warehouse_id, batch_id, movement_type, quantity, unit_cost,
    total_value, movement_date, purchase_id, notes, created_by)
  values (p_org, p_product, p_warehouse, v_batch, p_type, p_qty, p_unit_cost, v_value, p_date, p_purchase, p_notes, p_user);
  return v_batch;
end $$;

create function private.apply_stock_out(
  p_org uuid, p_product uuid, p_warehouse uuid, p_batch uuid, p_qty numeric,
  p_type public.movement_type, p_date date, p_sale uuid, p_expense uuid,
  p_cost_center uuid, p_notes text, p_user uuid
) returns numeric language plpgsql security definer set search_path = '' as $$
declare
  v_pq numeric; v_pv numeric; v_rem numeric := p_qty; v_total numeric := 0; v_avail numeric;
  r record; v_take numeric; v_cost numeric;
begin
  if p_qty is null or p_qty <= 0 then raise exception 'Quantity must be positive'; end if;
  if p_date is null then raise exception 'Date is required'; end if;
  select qty_on_hand, inventory_value into v_pq, v_pv from public.products
   where id = p_product and organization_id = p_org for update;
  if not found then raise exception 'Product not found'; end if;
  perform 1 from public.warehouses where id = p_warehouse and organization_id = p_org;
  if not found then raise exception 'Warehouse not found'; end if;

  if p_batch is not null then
    select qty_on_hand into v_avail from public.stock_batches
     where id = p_batch and organization_id = p_org and product_id = p_product and warehouse_id = p_warehouse;
    if not found then raise exception 'Batch not found'; end if;
  else
    select coalesce(sum(qty_on_hand), 0) into v_avail from public.stock_batches
     where organization_id = p_org and product_id = p_product and warehouse_id = p_warehouse;
  end if;
  if v_avail < p_qty then raise exception 'Insufficient stock'; end if;

  for r in select id, qty_on_hand from public.stock_batches
            where organization_id = p_org and product_id = p_product and warehouse_id = p_warehouse
              and qty_on_hand > 0 and (p_batch is null or id = p_batch)
            order by expiry_date nulls last, created_at, id for update
  loop
    exit when v_rem <= 0;
    v_take := least(r.qty_on_hand, v_rem);
    if v_take = v_pq then v_cost := v_pv; else v_cost := least(v_pv, round(v_take * v_pv / v_pq, 4)); end if;
    update public.stock_batches set qty_on_hand = qty_on_hand - v_take where id = r.id;
    insert into public.stock_movements (organization_id, product_id, warehouse_id, batch_id, movement_type, quantity, unit_cost,
      total_value, movement_date, sale_id, expense_id, cost_center_id, notes, created_by)
    values (p_org, p_product, p_warehouse, r.id, p_type, -v_take, round(v_cost / v_take, 6), -v_cost, p_date,
            p_sale, p_expense, p_cost_center, p_notes, p_user);
    v_pq := v_pq - v_take; v_pv := v_pv - v_cost; v_rem := v_rem - v_take; v_total := v_total + v_cost;
  end loop;
  update public.products set qty_on_hand = v_pq, inventory_value = v_pv where id = p_product;
  return v_total;
end $$;

-- ---------- public operations ----------
create function public.record_opening_stock(
  p_org uuid, p_product uuid, p_warehouse uuid, p_qty numeric, p_unit_cost numeric,
  p_batch_no text, p_expiry date, p_date date
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_batch uuid;
begin
  v_user := private.require_perm(p_org, 'inventory.write');
  v_batch := private.apply_stock_in(p_org, p_product, p_warehouse, p_qty, p_unit_cost, p_batch_no, p_expiry, 'opening', p_date, null, 'Opening inventory', v_user);
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'stock.opening', 'stock_batches', v_batch, jsonb_build_object('product', p_product, 'qty', p_qty, 'unit_cost', p_unit_cost));
  return v_batch;
end $$;

create function public.record_stock_out(
  p_org uuid, p_product uuid, p_warehouse uuid, p_batch uuid, p_qty numeric, p_date date,
  p_reason text, p_cost_center uuid, p_notes text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid; v_exp uuid := gen_random_uuid(); v_cost numeric;
  v_type public.movement_type; v_cat public.expense_category; v_src text;
begin
  v_user := private.require_perm(p_org, 'inventory.write');
  if p_reason = 'consumption' then v_type := 'consumption'; v_cat := 'production_inputs'; v_src := 'consumption';
  elsif p_reason = 'write_off' then v_type := 'write_off'; v_cat := 'inventory_loss'; v_src := 'write_off';
  else raise exception 'Invalid reason'; end if;
  if p_cost_center is not null then
    perform 1 from public.cost_centers where id = p_cost_center and organization_id = p_org;
    if not found then raise exception 'Cost center not found'; end if;
  end if;
  v_cost := private.apply_stock_out(p_org, p_product, p_warehouse, p_batch, p_qty, v_type, p_date, null, v_exp, p_cost_center, p_notes, v_user);
  insert into public.expenses (id, organization_id, category, amount, expense_date, description, cost_center_id, source_type, cash_paid, created_by)
  values (v_exp, p_org, v_cat, v_cost, p_date, p_notes, p_cost_center, v_src, false, v_user);
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'stock.' || p_reason, 'expenses', v_exp, jsonb_build_object('product', p_product, 'qty', p_qty, 'cost', v_cost));
  return jsonb_build_object('expense_id', v_exp, 'cost', v_cost);
end $$;

create function public.create_purchase(
  p_org uuid, p_supplier uuid, p_date date, p_due date, p_items jsonb,
  p_paid numeric default 0, p_method public.payment_method default 'cash', p_notes text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid; v_id uuid := gen_random_uuid(); v_total numeric(18,4) := 0; it jsonb;
  v_q numeric; v_c numeric; v_batch uuid; v_line numeric(18,4); v_prod uuid; v_wh uuid;
begin
  v_user := private.require_perm(p_org, 'purchases.write');
  if p_date is null then raise exception 'Date is required'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one item'; end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'Too many items'; end if;
  if p_paid is null or p_paid < 0 then raise exception 'Invalid paid amount'; end if;
  perform 1 from public.suppliers where id = p_supplier and organization_id = p_org;
  if not found then raise exception 'Supplier not found'; end if;

  insert into public.purchases (id, organization_id, supplier_id, purchase_date, due_date, total_amount, notes, created_by)
  values (v_id, p_org, p_supplier, p_date, p_due, 0, p_notes, v_user);

  for it in select * from jsonb_array_elements(p_items) loop
    v_prod := (it->>'product_id')::uuid; v_wh := (it->>'warehouse_id')::uuid;
    v_q := (it->>'quantity')::numeric; v_c := (it->>'unit_cost')::numeric;
    v_batch := private.apply_stock_in(p_org, v_prod, v_wh, v_q, v_c, it->>'batch_no', nullif(it->>'expiry_date', '')::date,
                                      'purchase_receipt', p_date, v_id, p_notes, v_user);
    v_line := round(v_q * v_c, 4);
    insert into public.purchase_items (organization_id, purchase_id, product_id, warehouse_id, batch_id, quantity, unit_cost, line_total)
    values (p_org, v_id, v_prod, v_wh, v_batch, v_q, v_c, v_line);
    v_total := v_total + v_line;
  end loop;

  if p_paid > v_total then raise exception 'Paid amount exceeds total'; end if;
  update public.purchases set total_amount = v_total where id = v_id;
  if p_paid > 0 then
    insert into public.payments (organization_id, kind, purchase_id, amount, paid_on, method, created_by)
    values (p_org, 'supplier_payment', v_id, p_paid, p_date, p_method, v_user);
  end if;
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'purchase.created', 'purchases', v_id, jsonb_build_object('total', v_total, 'paid', p_paid));
  return jsonb_build_object('id', v_id, 'total', v_total);
end $$;

create function public.create_sale(
  p_org uuid, p_customer uuid, p_date date, p_items jsonb,
  p_paid numeric default 0, p_method public.payment_method default 'cash', p_notes text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid; v_id uuid := gen_random_uuid(); v_total numeric(18,4) := 0; v_cogs numeric(18,4) := 0; it jsonb;
  v_q numeric; v_p numeric; v_prod uuid; v_wh uuid; v_cost numeric; v_line numeric(18,4);
begin
  v_user := private.require_perm(p_org, 'sales.write');
  if p_date is null then raise exception 'Date is required'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one item'; end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'Too many items'; end if;
  if p_paid is null or p_paid < 0 then raise exception 'Invalid paid amount'; end if;
  if p_customer is not null then
    perform 1 from public.customers where id = p_customer and organization_id = p_org;
    if not found then raise exception 'Customer not found'; end if;
  end if;

  insert into public.sales (id, organization_id, customer_id, sale_date, notes, created_by)
  values (v_id, p_org, p_customer, p_date, p_notes, v_user);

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

create function public.record_payment(
  p_org uuid, p_kind public.payment_kind, p_ref uuid, p_amount numeric, p_date date,
  p_method public.payment_method default 'cash', p_notes text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_total numeric; v_paid numeric; v_id uuid;
begin
  v_user := private.require_perm(p_org, 'finance.write');
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be positive'; end if;
  if p_date is null then raise exception 'Date is required'; end if;
  if p_kind = 'supplier_payment' then
    select total_amount into v_total from public.purchases where id = p_ref and organization_id = p_org for update;
    if not found then raise exception 'Purchase not found'; end if;
    select coalesce(sum(amount), 0) into v_paid from public.payments where purchase_id = p_ref;
    if p_amount > v_total - v_paid then raise exception 'Payment exceeds outstanding amount'; end if;
    insert into public.payments (organization_id, kind, purchase_id, amount, paid_on, method, notes, created_by)
    values (p_org, p_kind, p_ref, p_amount, p_date, p_method, p_notes, v_user) returning id into v_id;
  else
    select total_amount into v_total from public.sales where id = p_ref and organization_id = p_org for update;
    if not found then raise exception 'Sale not found'; end if;
    select coalesce(sum(amount), 0) into v_paid from public.payments where sale_id = p_ref;
    if p_amount > v_total - v_paid then raise exception 'Payment exceeds outstanding amount'; end if;
    insert into public.payments (organization_id, kind, sale_id, amount, paid_on, method, notes, created_by)
    values (p_org, p_kind, p_ref, p_amount, p_date, p_method, p_notes, v_user) returning id into v_id;
  end if;
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'payment.recorded', 'payments', v_id, jsonb_build_object('kind', p_kind, 'amount', p_amount));
  return v_id;
end $$;

create view public.purchase_balances with (security_invoker = true) as
select p.id, p.organization_id, p.supplier_id, p.purchase_date, p.due_date, p.total_amount,
       coalesce((select sum(amount) from public.payments x where x.purchase_id = p.id), 0) as paid_amount,
       p.total_amount - coalesce((select sum(amount) from public.payments x where x.purchase_id = p.id), 0) as outstanding_amount
from public.purchases p;
create view public.sale_balances with (security_invoker = true) as
select s.id, s.organization_id, s.customer_id, s.sale_date, s.total_amount, s.cogs_total,
       coalesce((select sum(amount) from public.payments x where x.sale_id = s.id), 0) as paid_amount,
       s.total_amount - coalesce((select sum(amount) from public.payments x where x.sale_id = s.id), 0) as outstanding_amount
from public.sales s;
grant select on public.purchase_balances, public.sale_balances to authenticated;

-- ---------- monthly report ----------
create function public.monthly_report(p_org uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_start date := date_trunc('month', p_month)::date;
  v_end date := (date_trunc('month', p_month) + interval '1 month')::date;
  v_open numeric; v_open_reg numeric; v_purch numeric; v_cons numeric; v_wo numeric; v_cogs numeric; v_close numeric; v_close_direct numeric;
  v_rev numeric; v_other_inc numeric; v_exp_total numeric; v_exp_cat jsonb; v_cash_in numeric; v_cash_out numeric;
  v_debt numeric; v_recv numeric; v_debts jsonb;
begin
  perform private.require_perm(p_org, 'reports.read');
  if p_month is null then raise exception 'Month is required'; end if;

  select coalesce(sum(total_value), 0) into v_open from public.stock_movements where organization_id = p_org and movement_date < v_start;
  select coalesce(sum(total_value) filter (where movement_type = 'opening'), 0),
         coalesce(sum(total_value) filter (where movement_type = 'purchase_receipt'), 0),
         coalesce(-sum(total_value) filter (where movement_type = 'consumption'), 0),
         coalesce(-sum(total_value) filter (where movement_type = 'write_off'), 0),
         coalesce(-sum(total_value) filter (where movement_type = 'sale'), 0)
    into v_open_reg, v_purch, v_cons, v_wo, v_cogs
    from public.stock_movements where organization_id = p_org and movement_date >= v_start and movement_date < v_end;
  select coalesce(sum(total_value), 0) into v_close_direct from public.stock_movements where organization_id = p_org and movement_date < v_end;
  v_close := v_open + v_open_reg + v_purch - v_cons - v_wo - v_cogs;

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

revoke all on function public.record_opening_stock(uuid,uuid,uuid,numeric,numeric,text,date,date) from public, anon;
revoke all on function public.record_stock_out(uuid,uuid,uuid,uuid,numeric,date,text,uuid,text) from public, anon;
revoke all on function public.create_purchase(uuid,uuid,date,date,jsonb,numeric,public.payment_method,text) from public, anon;
revoke all on function public.create_sale(uuid,uuid,date,jsonb,numeric,public.payment_method,text) from public, anon;
revoke all on function public.record_payment(uuid,public.payment_kind,uuid,numeric,date,public.payment_method,text) from public, anon;
revoke all on function public.monthly_report(uuid,date) from public, anon;
grant execute on function public.record_opening_stock(uuid,uuid,uuid,numeric,numeric,text,date,date) to authenticated;
grant execute on function public.record_stock_out(uuid,uuid,uuid,uuid,numeric,date,text,uuid,text) to authenticated;
grant execute on function public.create_purchase(uuid,uuid,date,date,jsonb,numeric,public.payment_method,text) to authenticated;
grant execute on function public.create_sale(uuid,uuid,date,jsonb,numeric,public.payment_method,text) to authenticated;
grant execute on function public.record_payment(uuid,public.payment_kind,uuid,numeric,date,public.payment_method,text) to authenticated;
grant execute on function public.monthly_report(uuid,date) to authenticated;
