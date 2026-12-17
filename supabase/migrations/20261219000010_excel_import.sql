-- Excel import: products with opening stock, customers / suppliers with opening debts.
-- One call imports the whole file in one transaction: either every row is saved or none is.
-- Rows whose product / contact already exists (same code or name) are skipped, so importing
-- the same file twice adds nothing twice.

create or replace function public.import_records(p_org uuid, p_kind text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid; v_today date; r jsonb; n int := 0;
  v_created int := 0; v_skipped int := 0; v_stock int := 0; v_debts int := 0; v_debt_total numeric(18,4) := 0;
  v_cats int := 0; v_whs int := 0; v_skipped_names text[] := '{}';
  v_name text; v_sku text; v_id uuid; v_cat uuid; v_wh uuid; v_default_wh uuid; v_txt text;
  v_qty numeric; v_cost numeric; v_amount numeric; v_date date; v_due date; v_kind public.product_kind;
begin
  if p_kind not in ('products', 'customers', 'suppliers') then raise exception 'Invalid import type'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'Nothing to import'; end if;
  if jsonb_array_length(p_rows) > 2000 then raise exception 'Too many rows'; end if;
  v_user := private.require_perm(p_org, case when p_kind = 'products' then 'inventory.write' else 'contacts.write' end);
  v_today := private.org_today(p_org);

  if p_kind = 'products' then
    for r in select * from jsonb_array_elements(p_rows) loop
      n := n + 1;
      v_name := trim(r->>'name');
      v_sku := nullif(trim(coalesce(r->>'sku', '')), '');
      if v_name is null or v_name = '' then raise exception 'Row %: name is required', n; end if;

      select id into v_id from public.products
       where organization_id = p_org
         and ((v_sku is not null and lower(sku) = lower(v_sku)) or lower(name) = lower(v_name))
       limit 1;
      if v_id is not null then
        v_skipped := v_skipped + 1; v_skipped_names := v_skipped_names || v_name;
        continue;
      end if;

      v_cat := null;
      v_txt := nullif(trim(coalesce(r->>'category', '')), '');
      if v_txt is not null then
        select id into v_cat from public.product_categories where organization_id = p_org and lower(name) = lower(v_txt) limit 1;
        if v_cat is null then
          insert into public.product_categories (organization_id, name) values (p_org, left(v_txt, 80)) returning id into v_cat;
          v_cats := v_cats + 1;
        end if;
      end if;

      v_kind := coalesce(nullif(r->>'kind', ''), 'input')::public.product_kind;
      insert into public.products (organization_id, category_id, name, sku, unit, kind, min_stock)
      values (p_org, v_cat, v_name, v_sku, trim(r->>'unit'), v_kind, coalesce((r->>'min_stock')::numeric, 0))
      returning id into v_id;
      v_created := v_created + 1;

      v_qty := coalesce((r->>'qty')::numeric, 0);
      if v_qty > 0 then
        v_cost := coalesce((r->>'unit_cost')::numeric, 0);
        v_txt := nullif(trim(coalesce(r->>'warehouse', '')), '');
        if v_txt is null then
          if v_default_wh is null then
            select id into v_default_wh from public.warehouses
             where organization_id = p_org and is_active order by created_at limit 1;
            if v_default_wh is null then
              insert into public.warehouses (organization_id, name) values (p_org, 'Əsas anbar') returning id into v_default_wh;
              v_whs := v_whs + 1;
            end if;
          end if;
          v_wh := v_default_wh;
        else
          select id into v_wh from public.warehouses where organization_id = p_org and lower(name) = lower(v_txt) limit 1;
          if v_wh is null then
            insert into public.warehouses (organization_id, name) values (p_org, left(v_txt, 80)) returning id into v_wh;
            v_whs := v_whs + 1;
          end if;
        end if;
        perform private.apply_stock_in(p_org, v_id, v_wh, v_qty, v_cost, nullif(trim(coalesce(r->>'batch', '')), ''),
          nullif(r->>'expiry', '')::date, 'opening', v_today, null, 'Excel idxalı — ilkin qalıq', v_user);
        v_stock := v_stock + 1;
      end if;
    end loop;

  else
    for r in select * from jsonb_array_elements(p_rows) loop
      n := n + 1;
      v_name := trim(r->>'name');
      if v_name is null or v_name = '' then raise exception 'Row %: name is required', n; end if;
      v_amount := coalesce((r->>'debt')::numeric, 0);
      if v_amount < 0 then raise exception 'Row %: amount must be positive', n; end if;
      if v_amount > 0 and not private.has_permission(p_org, case when p_kind = 'customers' then 'sales.write' else 'purchases.write' end) then
        raise exception 'Not allowed';
      end if;

      if p_kind = 'customers' then
        select id into v_id from public.customers where organization_id = p_org and lower(name) = lower(v_name) limit 1;
      else
        select id into v_id from public.suppliers where organization_id = p_org and lower(name) = lower(v_name) limit 1;
      end if;
      if v_id is not null then
        v_skipped := v_skipped + 1; v_skipped_names := v_skipped_names || v_name;
        continue;
      end if;

      if p_kind = 'customers' then
        insert into public.customers (organization_id, name, phone, email, address, notes)
        values (p_org, v_name, nullif(trim(coalesce(r->>'phone', '')), ''), nullif(trim(coalesce(r->>'email', '')), ''),
                nullif(trim(coalesce(r->>'address', '')), ''), nullif(trim(coalesce(r->>'notes', '')), ''))
        returning id into v_id;
      else
        insert into public.suppliers (organization_id, name, phone, email, address, notes)
        values (p_org, v_name, nullif(trim(coalesce(r->>'phone', '')), ''), nullif(trim(coalesce(r->>'email', '')), ''),
                nullif(trim(coalesce(r->>'address', '')), ''), nullif(trim(coalesce(r->>'notes', '')), ''))
        returning id into v_id;
      end if;
      v_created := v_created + 1;

      if v_amount > 0 then
        v_date := coalesce(nullif(r->>'debt_date', '')::date, v_today);
        v_due := nullif(r->>'due', '')::date;
        if v_due is not null and v_due < v_date then raise exception 'Row %: due date before debt date', n; end if;
        if p_kind = 'customers' then
          insert into public.sales (organization_id, customer_id, sale_date, due_date, total_amount, cogs_total, notes, is_opening, created_by)
          values (p_org, v_id, v_date, v_due, round(v_amount, 4), 0, coalesce(nullif(trim(coalesce(r->>'debt_note', '')), ''), 'Əvvəlki borc'), true, v_user);
        else
          insert into public.purchases (organization_id, supplier_id, purchase_date, due_date, total_amount, notes, is_opening, created_by)
          values (p_org, v_id, v_date, v_due, round(v_amount, 4), coalesce(nullif(trim(coalesce(r->>'debt_note', '')), ''), 'Əvvəlki borc'), true, v_user);
        end if;
        v_debts := v_debts + 1; v_debt_total := v_debt_total + round(v_amount, 4);
      end if;
    end loop;
  end if;

  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'import.' || p_kind, p_kind, null,
          jsonb_build_object('rows', n, 'created', v_created, 'skipped', v_skipped, 'stock_rows', v_stock, 'debts', v_debts, 'debt_total', v_debt_total));

  return jsonb_build_object('rows', n, 'created', v_created, 'skipped', v_skipped, 'skipped_names', to_jsonb(v_skipped_names[1:20]),
    'stock_rows', v_stock, 'categories_created', v_cats, 'warehouses_created', v_whs, 'debts', v_debts, 'debt_total', v_debt_total);
end $$;

revoke execute on function public.import_records(uuid, text, jsonb) from public, anon;
grant execute on function public.import_records(uuid, text, jsonb) to authenticated;
