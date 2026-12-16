-- ============ Business-type onboarding, production tracking and product attributes ============
-- Adds a per-organization business profile (type + onboarding answers), resumable two-step onboarding,
-- production sites (on cost_centers), crop cycles, harvests and type-specific product attributes.

-- ---------- permissions for production data ----------
insert into public.permissions (key, description) values
  ('production.read', 'View production sites, crops and harvests'),
  ('production.write', 'Manage production sites, crops and harvests')
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_key)
select r.id, p.key from public.roles r cross join public.permissions p
where p.key in ('production.read', 'production.write')
  and (r.key in ('owner', 'admin', 'manager', 'staff') or (r.key = 'viewer' and p.key = 'production.read'))
on conflict do nothing;

-- ---------- organization business profile ----------
create table public.organization_profiles (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  business_type public.activity_type not null,
  region text check (char_length(region) <= 80),
  details jsonb not null default '{}'::jsonb
    check (jsonb_typeof(details) = 'object' and pg_column_size(details) < 16000),
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger organization_profiles_updated before update on public.organization_profiles
  for each row execute function private.set_updated_at();
alter table public.organization_profiles enable row level security;
grant select on public.organization_profiles to authenticated;
create policy organization_profiles_select on public.organization_profiles for select to authenticated
  using (private.is_org_member(organization_id));
-- Writes go through start_onboarding / complete_onboarding only.

-- Existing organizations: their first activity becomes the business type; they are already set up.
insert into public.organization_profiles (organization_id, business_type, onboarding_completed_at)
select o.id,
       coalesce((select a.activity from public.organization_activities a where a.organization_id = o.id order by a.created_at, a.activity limit 1), 'other'),
       now()
from public.organizations o
on conflict (organization_id) do nothing;

-- ---------- product attributes (seed variety, active ingredient, ...) ----------
alter table public.products add column attributes jsonb not null default '{}'::jsonb
  check (jsonb_typeof(attributes) = 'object' and pg_column_size(attributes) < 4000);
grant insert (attributes), update (attributes) on public.products to authenticated;

-- ---------- production sites = cost centers of type greenhouse/farm ----------
alter table public.cost_centers
  add column area numeric(14,2) check (area >= 0),
  add column area_unit text check (area_unit in ('m2', 'ha', 'sot')),
  add column notes text check (char_length(notes) <= 500);
grant insert (area, area_unit, notes), update (area, area_unit, notes) on public.cost_centers to authenticated;
create policy cost_centers_ins_production on public.cost_centers for insert to authenticated
  with check (type in ('greenhouse', 'farm') and private.has_permission(organization_id, 'production.write'));
create policy cost_centers_upd_production on public.cost_centers for update to authenticated
  using (type in ('greenhouse', 'farm') and private.has_permission(organization_id, 'production.write'))
  with check (type in ('greenhouse', 'farm') and private.has_permission(organization_id, 'production.write'));

-- ---------- crop cycles ----------
create type public.crop_stage as enum
  ('planned', 'sowing', 'seedling', 'vegetative', 'flowering', 'fruiting', 'harvesting', 'completed');

create table public.crop_cycles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  cost_center_id uuid,
  crop text not null check (char_length(crop) between 1 and 80),
  variety text check (char_length(variety) <= 80),
  area numeric(14,2) check (area >= 0),
  planted_on date,
  expected_harvest_on date,
  stage public.crop_stage not null default 'planned',
  expected_yield numeric(14,3) check (expected_yield >= 0),
  yield_unit text not null default 'kg' check (char_length(yield_unit) between 1 and 16),
  notes text check (char_length(notes) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, cost_center_id) references public.cost_centers (organization_id, id),
  check (expected_harvest_on is null or planted_on is null or expected_harvest_on >= planted_on)
);
create index on public.crop_cycles (organization_id, stage);
create index on public.crop_cycles (organization_id, cost_center_id);
create trigger crop_cycles_updated before update on public.crop_cycles for each row execute function private.set_updated_at();

create table public.harvests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  crop_cycle_id uuid not null,
  harvest_date date not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit text not null check (char_length(unit) between 1 and 16),
  notes text check (char_length(notes) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (organization_id, crop_cycle_id) references public.crop_cycles (organization_id, id) on delete cascade
);
create index on public.harvests (organization_id, harvest_date);
create index on public.harvests (organization_id, crop_cycle_id);

alter table public.crop_cycles enable row level security;
alter table public.harvests enable row level security;
grant select on public.crop_cycles, public.harvests to authenticated;
grant insert (organization_id, cost_center_id, crop, variety, area, planted_on, expected_harvest_on, stage, expected_yield, yield_unit, notes),
      update (cost_center_id, crop, variety, area, planted_on, expected_harvest_on, stage, expected_yield, yield_unit, notes)
  on public.crop_cycles to authenticated;
grant insert (organization_id, crop_cycle_id, harvest_date, quantity, unit, notes), delete on public.harvests to authenticated;

create policy crop_cycles_select on public.crop_cycles for select to authenticated using (private.has_permission(organization_id, 'production.read'));
create policy crop_cycles_ins on public.crop_cycles for insert to authenticated with check (private.has_permission(organization_id, 'production.write'));
create policy crop_cycles_upd on public.crop_cycles for update to authenticated
  using (private.has_permission(organization_id, 'production.write')) with check (private.has_permission(organization_id, 'production.write'));
create policy harvests_select on public.harvests for select to authenticated using (private.has_permission(organization_id, 'production.read'));
create policy harvests_ins on public.harvests for insert to authenticated with check (private.has_permission(organization_id, 'production.write'));
create policy harvests_del on public.harvests for delete to authenticated using (private.has_permission(organization_id, 'production.write'));

-- ---------- step 1: create (or update while unfinished) the organization ----------
create function public.start_onboarding(
  p_business_type public.activity_type, p_name text, p_country text, p_region text, p_city text,
  p_phone text, p_currency text default 'AZN', p_locale text default 'az'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_org uuid;
  v_slug text;
  v_res jsonb;
begin
  if v_user is null then raise exception 'Not authenticated'; end if;
  if p_business_type is null then raise exception 'Select a business type'; end if;
  if p_region is not null and char_length(trim(p_region)) > 80 then raise exception 'Region is too long'; end if;

  -- Resume: an organization this user owns whose onboarding is not finished yet.
  select o.id, o.slug into v_org, v_slug
    from public.organizations o
    join public.organization_profiles p on p.organization_id = o.id
    join public.organization_members m on m.organization_id = o.id and m.user_id = v_user
    join public.roles r on r.id = m.role_id and r.key = 'owner'
   where p.onboarding_completed_at is null
   order by o.created_at desc limit 1;

  if v_org is null then
    v_res := public.create_organization(p_name, p_country, p_city, p_phone, null,
                                        array[p_business_type], p_currency, coalesce(p_locale, 'az'));
    v_org := (v_res->>'id')::uuid;
    v_slug := v_res->>'slug';
    insert into public.organization_profiles (organization_id, business_type, region)
    values (v_org, p_business_type, nullif(trim(p_region), ''));
  else
    if p_name is null or char_length(trim(p_name)) < 2 then raise exception 'Business name is required'; end if;
    if p_country is null or char_length(trim(p_country)) < 2 then raise exception 'Country is required'; end if;
    if upper(coalesce(p_currency, 'AZN')) !~ '^[A-Z]{3}$' then raise exception 'Invalid currency code'; end if;
    update public.organizations
       set name = trim(p_name), country = trim(p_country), city = nullif(trim(p_city), ''), contact_phone = nullif(trim(p_phone), '')
     where id = v_org;
    update public.organization_settings set currency = upper(coalesce(p_currency, 'AZN')) where organization_id = v_org;
    update public.organization_profiles
       set business_type = p_business_type, region = nullif(trim(p_region), ''),
           details = case when business_type = p_business_type then details else '{}'::jsonb end
     where organization_id = v_org;
    delete from public.organization_activities where organization_id = v_org;
    insert into public.organization_activities (organization_id, activity) values (v_org, p_business_type);
  end if;

  return jsonb_build_object('id', v_org, 'slug', v_slug);
end $$;

-- ---------- step 2: save type-specific answers and set the workspace up ----------
create function public.complete_onboarding(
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
              case when v_n = 1 and p_site_area >= 0 then round(p_site_area, 2) end, v_unit);
    end loop;
  end if;

  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'organization.onboarded', 'organization_profiles', p_org, jsonb_build_object('business_type', v_type));
  return jsonb_build_object('slug', v_slug);
end $$;

revoke all on function public.start_onboarding(public.activity_type, text, text, text, text, text, text, text) from public, anon;
revoke all on function public.complete_onboarding(uuid, jsonb, text[], text, int, numeric) from public, anon;
grant execute on function public.start_onboarding(public.activity_type, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.complete_onboarding(uuid, jsonb, text[], text, int, numeric) to authenticated;
