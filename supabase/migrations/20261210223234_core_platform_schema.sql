
-- ============ AgroPilot core platform ============
create schema if not exists private;
grant usage on schema private to authenticated;

create type public.activity_type as enum
  ('greenhouse','farm','agrochemical','seeds_nursery','agricultural_services','other');

-- ---------- generic updated_at trigger ----------
create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated before update on public.profiles
  for each row execute function private.set_updated_at();

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, nullif(new.raw_user_meta_data->>'full_name',''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------- organizations ----------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique,
  country text not null check (char_length(country) between 2 and 80),
  city text check (char_length(city) <= 80),
  contact_phone text check (char_length(contact_phone) <= 40),
  contact_email text check (char_length(contact_email) <= 254),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger organizations_updated before update on public.organizations
  for each row execute function private.set_updated_at();

-- ---------- permissions / roles (global reference data) ----------
create table public.permissions (
  key text primary key,
  description text not null
);
create table public.roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null
);
create table public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_key text not null references public.permissions(key) on delete cascade,
  primary key (role_id, permission_key)
);

-- ---------- membership ----------
create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id uuid not null references public.roles(id),
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);
create index on public.organization_members (user_id);

create table public.organization_activities (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  activity public.activity_type not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, activity)
);

create table public.organization_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  currency text not null default 'AZN' check (char_length(currency) = 3),
  locale text not null default 'en' check (locale in ('en','az','ru')),
  timezone text not null default 'Asia/Baku',
  updated_at timestamptz not null default now()
);
create trigger org_settings_updated before update on public.organization_settings
  for each row execute function private.set_updated_at();

create table public.audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  action text not null,
  table_name text,
  record_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_logs (organization_id, created_at desc);

-- ---------- seed reference data (roles & permissions, not demo data) ----------
insert into public.permissions (key, description) values
 ('org.manage','Edit organization, activities and settings'),
 ('members.manage','Manage members and roles'),
 ('audit.read','View audit log'),
 ('inventory.read','View inventory'),('inventory.write','Change inventory'),
 ('contacts.read','View customers and suppliers'),('contacts.write','Edit customers and suppliers'),
 ('sales.read','View sales'),('sales.write','Create sales'),
 ('purchases.read','View purchases'),('purchases.write','Create purchases'),
 ('finance.read','View finance'),('finance.write','Edit finance'),
 ('reports.read','View reports');

insert into public.roles (key, name) values
 ('owner','Owner'),('admin','Admin'),('manager','Manager'),('staff','Staff'),('viewer','Viewer');

insert into public.role_permissions (role_id, permission_key)
select r.id, p.key from public.roles r cross join public.permissions p
where r.key in ('owner','admin')
   or (r.key = 'manager' and p.key not in ('org.manage','members.manage','audit.read'))
   or (r.key = 'staff' and p.key in ('inventory.read','inventory.write','contacts.read','contacts.write','sales.read','sales.write','purchases.read'))
   or (r.key = 'viewer' and p.key like '%.read' and p.key <> 'audit.read');

-- ---------- RLS helper functions ----------
create function private.is_org_member(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organization_members m
                 where m.organization_id = org and m.user_id = (select auth.uid()));
$$;

create function private.has_permission(org uuid, perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    join public.role_permissions rp on rp.role_id = m.role_id
    where m.organization_id = org and m.user_id = (select auth.uid())
      and rp.permission_key = perm);
$$;
revoke all on function private.is_org_member(uuid) from public, anon;
revoke all on function private.has_permission(uuid, text) from public, anon;
grant execute on function private.is_org_member(uuid) to authenticated;
grant execute on function private.has_permission(uuid, text) to authenticated;

-- ---------- enable RLS everywhere ----------
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.permissions enable row level security;
alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_activities enable row level security;
alter table public.organization_settings enable row level security;
alter table public.audit_logs enable row level security;

-- anon gets nothing
revoke all on public.profiles, public.organizations, public.permissions, public.roles,
  public.role_permissions, public.organization_members, public.organization_activities,
  public.organization_settings, public.audit_logs from anon;

-- ---------- policies ----------
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or exists (
    select 1 from public.organization_members a join public.organization_members b
      on a.organization_id = b.organization_id
    where a.user_id = (select auth.uid()) and b.user_id = profiles.id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy orgs_select on public.organizations for select to authenticated
  using (private.is_org_member(id));
create policy orgs_update on public.organizations for update to authenticated
  using (private.has_permission(id,'org.manage')) with check (private.has_permission(id,'org.manage'));

create policy permissions_select on public.permissions for select to authenticated using (true);
create policy roles_select on public.roles for select to authenticated using (true);
create policy role_permissions_select on public.role_permissions for select to authenticated using (true);

create policy members_select on public.organization_members for select to authenticated
  using (private.is_org_member(organization_id));
-- no client insert/update/delete on members: handled later by secure invite functions

create policy activities_select on public.organization_activities for select to authenticated
  using (private.is_org_member(organization_id));
create policy activities_insert on public.organization_activities for insert to authenticated
  with check (private.has_permission(organization_id,'org.manage'));
create policy activities_delete on public.organization_activities for delete to authenticated
  using (private.has_permission(organization_id,'org.manage'));

create policy settings_select on public.organization_settings for select to authenticated
  using (private.is_org_member(organization_id));
create policy settings_update on public.organization_settings for update to authenticated
  using (private.has_permission(organization_id,'org.manage'))
  with check (private.has_permission(organization_id,'org.manage'));

create policy audit_select on public.audit_logs for select to authenticated
  using (private.has_permission(organization_id,'audit.read'));

-- ---------- secure organization creation ----------
create function public.create_organization(
  p_name text, p_country text, p_city text, p_phone text, p_email text,
  p_activities public.activity_type[],
  p_currency text default 'AZN', p_locale text default 'en'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_org uuid;
  v_slug text;
  v_owner uuid;
begin
  if v_user is null then raise exception 'Not authenticated'; end if;
  if p_name is null or char_length(trim(p_name)) < 2 then raise exception 'Business name is required'; end if;
  if p_country is null or char_length(trim(p_country)) < 2 then raise exception 'Country is required'; end if;
  if p_activities is null or cardinality(p_activities) = 0 then raise exception 'Select at least one activity'; end if;

  select id into v_owner from public.roles where key = 'owner';
  v_slug := trim(both '-' from regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g'));
  if v_slug = '' then v_slug := 'org'; end if;
  v_slug := left(v_slug, 40) || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6);

  insert into public.organizations (name, slug, country, city, contact_phone, contact_email, created_by)
  values (trim(p_name), v_slug, trim(p_country), nullif(trim(p_city),''), nullif(trim(p_phone),''), nullif(trim(p_email),''), v_user)
  returning id into v_org;

  insert into public.organization_members (organization_id, user_id, role_id) values (v_org, v_user, v_owner);
  insert into public.organization_activities (organization_id, activity)
    select v_org, a from (select distinct unnest(p_activities) as a) s;
  insert into public.organization_settings (organization_id, currency, locale)
    values (v_org, upper(coalesce(p_currency,'AZN')), coalesce(p_locale,'en'));
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id)
    values (v_org, v_user, 'organization.created', 'organizations', v_org);

  return jsonb_build_object('id', v_org, 'slug', v_slug);
end $$;
revoke all on function public.create_organization(text,text,text,text,text,public.activity_type[],text,text) from public, anon;
grant execute on function public.create_organization(text,text,text,text,text,public.activity_type[],text,text) to authenticated;
