-- Fixes after the onboarding launch:
--   1. One organization per owner: create_organization is internal only and start_onboarding
--      refuses to create a second organization.
--   2. Harvests can be posted into stock (product + warehouse) through record_harvest.
--   3. Organization settings RPC and team management (member list, invitation links).

-- 1. Duplicate organizations ---------------------------------------------------------------
revoke execute on function public.create_organization(text, text, text, text, text, activity_type[], text, text) from public, anon, authenticated;

create or replace function public.start_onboarding(
  p_business_type activity_type, p_name text, p_country text, p_region text, p_city text, p_phone text,
  p_currency text default 'AZN', p_locale text default 'az')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_org uuid;
  v_slug text;
  v_res jsonb;
begin
  if v_user is null then raise exception 'Not authenticated'; end if;
  if p_business_type is null then raise exception 'Select a business type'; end if;
  if p_region is not null and char_length(trim(p_region)) > 80 then raise exception 'Region is too long'; end if;

  select o.id, o.slug into v_org, v_slug
    from public.organizations o
    join public.organization_profiles p on p.organization_id = o.id
    join public.organization_members m on m.organization_id = o.id and m.user_id = v_user
    join public.roles r on r.id = m.role_id and r.key = 'owner'
   where p.onboarding_completed_at is null
   order by o.created_at desc limit 1;

  if v_org is null then
    -- A user who already belongs to a set-up organization (own or invited) does not get another one.
    if exists (
      select 1 from public.organization_members m
        left join public.organization_profiles p on p.organization_id = m.organization_id
       where m.user_id = v_user and (p.organization_id is null or p.onboarding_completed_at is not null)
    ) then
      raise exception 'You already have an organization';
    end if;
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

-- 2. Harvest -> stock --------------------------------------------------------------------------
alter table public.harvests
  add column if not exists product_id uuid,
  add column if not exists warehouse_id uuid,
  add column if not exists batch_id uuid,
  add column if not exists posted_to_stock boolean not null default false;

alter table public.harvests
  add constraint harvests_product_fk foreign key (organization_id, product_id) references public.products (organization_id, id),
  add constraint harvests_warehouse_fk foreign key (organization_id, warehouse_id) references public.warehouses (organization_id, id);
create index if not exists harvests_product_idx on public.harvests (product_id) where product_id is not null;
create index if not exists harvests_warehouse_idx on public.harvests (warehouse_id) where warehouse_id is not null;

-- A harvest that put goods into stock can no longer be deleted (stock would no longer match).
drop policy if exists harvests_del on public.harvests;
create policy harvests_del on public.harvests for delete to authenticated
  using (private.has_permission(organization_id, 'production.write') and not posted_to_stock);

create or replace function public.record_harvest(
  p_org uuid, p_cycle uuid, p_date date, p_qty numeric, p_unit text, p_notes text default null,
  p_product uuid default null, p_warehouse uuid default null, p_unit_cost numeric default 0)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid; v_id uuid; v_batch uuid; v_unit text := nullif(trim(p_unit), ''); v_crop text;
begin
  v_user := private.require_perm(p_org, 'production.write');
  if p_qty is null or p_qty <= 0 then raise exception 'Quantity must be positive'; end if;
  if p_date is null then raise exception 'Date is required'; end if;
  select crop into v_crop from public.crop_cycles where id = p_cycle and organization_id = p_org;
  if not found then raise exception 'Crop cycle not found'; end if;
  if (p_product is null) <> (p_warehouse is null) then raise exception 'Select both product and warehouse'; end if;

  if p_product is not null then
    if not private.has_permission(p_org, 'inventory.write') then raise exception 'Not allowed'; end if;
    -- Stock is kept in the product's own unit.
    select unit into v_unit from public.products where id = p_product and organization_id = p_org;
    if not found then raise exception 'Product not found'; end if;
    v_batch := private.apply_stock_in(p_org, p_product, p_warehouse, p_qty, coalesce(p_unit_cost, 0),
      'H-' || to_char(p_date, 'YYYYMMDD'), null, 'adjustment_in', p_date, null,
      left(coalesce('Məhsul yığımı: ' || v_crop, 'Məhsul yığımı'), 200), v_user);
  end if;

  insert into public.harvests (organization_id, crop_cycle_id, harvest_date, quantity, unit, notes, created_by,
                               product_id, warehouse_id, batch_id, posted_to_stock)
  values (p_org, p_cycle, p_date, p_qty, coalesce(v_unit, 'kg'), nullif(trim(p_notes), ''), v_user,
          p_product, p_warehouse, v_batch, p_product is not null)
  returning id into v_id;

  if p_product is not null then
    insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
    values (p_org, v_user, 'harvest.stock_in', 'harvests', v_id,
            jsonb_build_object('product', p_product, 'warehouse', p_warehouse, 'qty', p_qty));
  end if;
  return v_id;
end $$;
revoke execute on function public.record_harvest(uuid, uuid, date, numeric, text, text, uuid, uuid, numeric) from public, anon;
grant execute on function public.record_harvest(uuid, uuid, date, numeric, text, text, uuid, uuid, numeric) to authenticated;

-- 3. Settings ----------------------------------------------------------------------------------
create or replace function public.update_organization_settings(
  p_org uuid, p_name text, p_country text, p_region text, p_city text, p_phone text, p_email text,
  p_currency text, p_timezone text, p_business_type activity_type, p_details jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  v_user := private.require_perm(p_org, 'org.manage');
  if p_name is null or char_length(trim(p_name)) < 2 or char_length(trim(p_name)) > 120 then raise exception 'Business name is required'; end if;
  if p_country is null or char_length(trim(p_country)) < 2 then raise exception 'Country is required'; end if;
  if upper(coalesce(p_currency, 'AZN')) !~ '^[A-Z]{3}$' then raise exception 'Invalid currency code'; end if;
  if p_timezone is not null and not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'Invalid time zone';
  end if;
  if p_details is not null and jsonb_typeof(p_details) <> 'object' then raise exception 'Invalid details'; end if;
  if p_business_type is null then raise exception 'Select a business type'; end if;

  update public.organizations
     set name = trim(p_name), country = trim(p_country), city = nullif(trim(p_city), ''),
         contact_phone = nullif(trim(p_phone), ''), contact_email = nullif(trim(p_email), '')
   where id = p_org;
  update public.organization_settings
     set currency = upper(coalesce(p_currency, 'AZN')), timezone = coalesce(p_timezone, timezone)
   where organization_id = p_org;
  insert into public.organization_profiles (organization_id, business_type, region, details, onboarding_completed_at)
  values (p_org, p_business_type, nullif(trim(p_region), ''), coalesce(p_details, '{}'::jsonb), now())
  on conflict (organization_id) do update
     set business_type = excluded.business_type, region = excluded.region,
         details = coalesce(p_details, public.organization_profiles.details);
  delete from public.organization_activities where organization_id = p_org and activity <> p_business_type;
  insert into public.organization_activities (organization_id, activity) values (p_org, p_business_type)
  on conflict do nothing;
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'org.settings_updated', 'organizations', p_org, jsonb_build_object('business_type', p_business_type));
end $$;
revoke execute on function public.update_organization_settings(uuid, text, text, text, text, text, text, text, text, activity_type, jsonb) from public, anon;
grant execute on function public.update_organization_settings(uuid, text, text, text, text, text, text, text, text, activity_type, jsonb) to authenticated;

-- Member list with e-mail addresses (auth.users is not readable by clients).
create or replace function public.list_members(p_org uuid)
returns table (user_id uuid, email text, full_name text, role_key text, role_name text, joined_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not private.is_org_member(p_org) then raise exception 'Not allowed'; end if;
  return query
    select m.user_id, u.email::text, p.full_name, r.key, r.name, m.created_at
      from public.organization_members m
      join public.roles r on r.id = m.role_id
      left join auth.users u on u.id = m.user_id
      left join public.profiles p on p.id = m.user_id
     where m.organization_id = p_org
     order by private.role_rank(r.key) desc, m.created_at;
end $$;
revoke execute on function public.list_members(uuid) from public, anon;
grant execute on function public.list_members(uuid) to authenticated;

-- Invitation links.
create table if not exists public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  token text not null unique default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  role_key text not null check (role_key in ('admin', 'manager', 'staff', 'viewer')),
  email text check (email is null or char_length(email) <= 254),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_by uuid references auth.users (id) on delete set null,
  accepted_at timestamptz,
  revoked_at timestamptz
);
create index if not exists organization_invitations_org_idx on public.organization_invitations (organization_id);
alter table public.organization_invitations enable row level security;
create policy organization_invitations_select on public.organization_invitations for select to authenticated
  using (private.has_permission(organization_id, 'members.manage'));
grant select on public.organization_invitations to authenticated;

create or replace function public.create_invitation(p_org uuid, p_role_key text, p_email text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_caller_role text; v_token text;
begin
  v_user := private.require_perm(p_org, 'members.manage');
  if p_role_key not in ('admin', 'manager', 'staff', 'viewer') then raise exception 'Unknown role'; end if;
  select r.key into v_caller_role from public.organization_members m join public.roles r on r.id = m.role_id
   where m.organization_id = p_org and m.user_id = v_user;
  if v_caller_role <> 'owner' and private.role_rank(p_role_key) >= private.role_rank(v_caller_role) then
    raise exception 'You cannot assign a role higher than your own';
  end if;
  if (select count(*) from public.organization_invitations
       where organization_id = p_org and accepted_at is null and revoked_at is null and expires_at > now()) >= 50 then
    raise exception 'Too many open invitations';
  end if;
  insert into public.organization_invitations (organization_id, role_key, email, created_by)
  values (p_org, p_role_key, nullif(lower(trim(p_email)), ''), v_user)
  returning token into v_token;
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'member.invited', 'organization_invitations', null, jsonb_build_object('role', p_role_key));
  return v_token;
end $$;

create or replace function public.revoke_invitation(p_org uuid, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm(p_org, 'members.manage');
  update public.organization_invitations set revoked_at = now()
   where id = p_id and organization_id = p_org and accepted_at is null and revoked_at is null;
end $$;

-- What the invitation page shows before accepting. Only reveals the organization name and role.
create or replace function public.get_invitation(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select jsonb_build_object('organization', o.name, 'role', r.name, 'email', i.email,
           'valid', i.accepted_at is null and i.revoked_at is null and i.expires_at > now())
    into v
    from public.organization_invitations i
    join public.organizations o on o.id = i.organization_id
    join public.roles r on r.key = i.role_key
   where i.token = p_token;
  return v;
end $$;

create or replace function public.accept_invitation(p_token text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid(); v_inv public.organization_invitations; v_slug text; v_role uuid;
begin
  if v_user is null then raise exception 'Not authenticated'; end if;
  select * into v_inv from public.organization_invitations where token = p_token for update;
  if not found or v_inv.revoked_at is not null or v_inv.expires_at <= now()
     or (v_inv.accepted_at is not null and v_inv.accepted_by <> v_user) then
    raise exception 'Invitation is no longer valid';
  end if;
  if v_inv.email is not null and v_inv.email <> lower(coalesce(auth.email(), '')) then
    raise exception 'This invitation is for a different e-mail address';
  end if;
  select slug into v_slug from public.organizations where id = v_inv.organization_id;
  if not exists (select 1 from public.organization_members where organization_id = v_inv.organization_id and user_id = v_user) then
    select id into v_role from public.roles where key = v_inv.role_key;
    insert into public.organization_members (organization_id, user_id, role_id) values (v_inv.organization_id, v_user, v_role);
    update public.organization_invitations set accepted_by = v_user, accepted_at = now() where id = v_inv.id;
    insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
    values (v_inv.organization_id, v_user, 'member.joined', 'organization_members', v_user, jsonb_build_object('role', v_inv.role_key));
  end if;
  return v_slug;
end $$;

revoke execute on function public.create_invitation(uuid, text, text) from public, anon;
revoke execute on function public.revoke_invitation(uuid, uuid) from public, anon;
revoke execute on function public.get_invitation(text) from public, anon;
revoke execute on function public.accept_invitation(text) from public, anon;
grant execute on function public.create_invitation(uuid, text, text) to authenticated;
grant execute on function public.revoke_invitation(uuid, uuid) to authenticated;
grant execute on function public.get_invitation(text) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
