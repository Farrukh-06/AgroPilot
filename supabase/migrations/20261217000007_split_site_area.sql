-- Onboarding: the total area entered for greenhouses / fields is split evenly over the created sites
-- (previously only a single site got an area, so dashboards showed 0 for several sites).
create or replace function public.complete_onboarding(
  p_org uuid, p_details jsonb, p_categories text[], p_warehouse text, p_site_count int, p_site_area numeric
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_type public.activity_type;
  v_slug text;
  v_done timestamptz;
  v_cat text;
  v_n int := least(greatest(coalesce(p_site_count, 0), 0), 50);
  v_unit text;
  v_label text;
  i int;
begin
  if v_user is null then raise exception 'Not authenticated'; end if;
  if not private.has_permission(p_org, 'org.manage') then raise exception 'Not allowed'; end if;
  if p_details is null or jsonb_typeof(p_details) <> 'object' then raise exception 'Invalid details'; end if;

  select p.business_type, p.onboarding_completed_at into v_type, v_done
    from public.organization_profiles p where p.organization_id = p_org for update;
  if not found then raise exception 'Organization profile not found'; end if;
  select slug into v_slug from public.organizations where id = p_org;
  if v_done is not null then return jsonb_build_object('slug', v_slug); end if;

  update public.organization_profiles set details = p_details, onboarding_completed_at = now() where organization_id = p_org;

  -- product categories chosen during onboarding
  if p_categories is not null then
    foreach v_cat in array p_categories[1:30] loop
      v_cat := trim(v_cat);
      if char_length(v_cat) between 1 and 80 then
        insert into public.product_categories (organization_id, name) values (p_org, v_cat) on conflict do nothing;
      end if;
    end loop;
  end if;

  -- main warehouse
  if char_length(trim(coalesce(p_warehouse, ''))) between 1 and 80
     and not exists (select 1 from public.warehouses where organization_id = p_org) then
    insert into public.warehouses (organization_id, name) values (p_org, trim(p_warehouse));
  end if;

  -- greenhouses / fields as production sites
  if v_type in ('greenhouse', 'farm') and v_n > 0 and not exists (
       select 1 from public.cost_centers where organization_id = p_org and type::text = v_type::text) then
    v_unit := case when v_type = 'greenhouse' then 'm2' else 'ha' end;
    v_label := case when v_type = 'greenhouse' then 'İstixana' else 'Sahə' end;
    for i in 1..v_n loop
      insert into public.cost_centers (organization_id, name, type, area, area_unit)
      values (p_org, v_label || ' ' || i, v_type::text::public.cost_center_type,
              case when p_site_area > 0 then round(p_site_area / v_n, 2) end, v_unit);
    end loop;
  end if;

  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'organization.onboarded', 'organization_profiles', p_org, jsonb_build_object('business_type', v_type));
  return jsonb_build_object('slug', v_slug);
end $$;

-- Repair organizations onboarded before this fix: sites created at onboarding without an area.
update public.cost_centers c
   set area = round((p.details->>(case when p.business_type = 'greenhouse' then 'total_area' else 'total_land' end))::numeric / n.cnt, 2)
  from public.organization_profiles p,
       lateral (select count(*) cnt from public.cost_centers x where x.organization_id = p.organization_id and x.type::text = p.business_type::text) n
 where c.organization_id = p.organization_id and c.type::text = p.business_type::text and c.area is null
   and p.business_type in ('greenhouse', 'farm')
   and c.name ~ '^(İstixana|Sahə) [0-9]+$'  -- only the sites onboarding created
   and (p.details->>(case when p.business_type = 'greenhouse' then 'total_area' else 'total_land' end)) ~ '^[0-9]+(\.[0-9]+)?$'
   and n.cnt > 0;
