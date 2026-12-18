
-- ===== 1. Least-privilege table grants (RLS is the 2nd layer, not the only one) =====
revoke all on all tables in schema public from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;

grant select on public.profiles, public.organizations, public.permissions, public.roles,
  public.role_permissions, public.organization_members, public.organization_activities,
  public.organization_settings, public.audit_logs to authenticated;

grant update (full_name, phone) on public.profiles to authenticated;
grant update (name, country, city, contact_phone, contact_email) on public.organizations to authenticated;
grant update (currency, locale, timezone) on public.organization_settings to authenticated;
grant insert (organization_id, activity), delete on public.organization_activities to authenticated;
-- members, audit_logs, roles, permissions: read-only from the client. Writes go through functions below.

-- ===== 2. Role hierarchy helper =====
create function private.role_rank(role_key text) returns int
language sql immutable set search_path = '' as $$
  select case role_key when 'owner' then 3 when 'admin' then 2 else 1 end;
$$;

-- ===== 3. Hardened create_organization (same signature as the app's server action) =====
create or replace function public.create_organization(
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
  v_currency text := upper(coalesce(p_currency, 'AZN'));
begin
  if v_user is null then raise exception 'Not authenticated'; end if;
  if p_name is null or char_length(trim(p_name)) < 2 then raise exception 'Business name is required'; end if;
  if p_country is null or char_length(trim(p_country)) < 2 then raise exception 'Country is required'; end if;
  if p_activities is null or cardinality(p_activities) = 0 then raise exception 'Select at least one activity'; end if;
  if v_currency !~ '^[A-Z]{3}$' then raise exception 'Invalid currency code'; end if;
  if (select count(*) from public.organizations where created_by = v_user) >= 10 then
    raise exception 'Organization limit reached';
  end if;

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
    values (v_org, v_currency, coalesce(p_locale,'en'));
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id)
    values (v_org, v_user, 'organization.created', 'organizations', v_org);

  return jsonb_build_object('id', v_org, 'slug', v_slug);
end $$;

-- ===== 4. Secure membership management =====
create function public.change_member_role(p_org uuid, p_user uuid, p_role_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_caller uuid := auth.uid();
  v_caller_role text; v_target_role text; v_new_role uuid;
begin
  if v_caller is null then raise exception 'Not authenticated'; end if;
  if not private.has_permission(p_org, 'members.manage') then raise exception 'Not allowed'; end if;
  if v_caller = p_user then raise exception 'You cannot change your own role'; end if;

  select r.key into v_caller_role from public.organization_members m
    join public.roles r on r.id = m.role_id where m.organization_id = p_org and m.user_id = v_caller;
  select r.key into v_target_role from public.organization_members m
    join public.roles r on r.id = m.role_id where m.organization_id = p_org and m.user_id = p_user;
  if v_target_role is null then raise exception 'Member not found'; end if;
  select id into v_new_role from public.roles where key = p_role_key;
  if v_new_role is null then raise exception 'Unknown role'; end if;

  if v_caller_role <> 'owner' then
    if private.role_rank(v_target_role) >= private.role_rank(v_caller_role) then
      raise exception 'You cannot modify a member of equal or higher rank';
    end if;
    if private.role_rank(p_role_key) > private.role_rank(v_caller_role) or p_role_key = 'owner' then
      raise exception 'You cannot assign a role higher than your own';
    end if;
  end if;

  update public.organization_members set role_id = v_new_role
    where organization_id = p_org and user_id = p_user;
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
    values (p_org, v_caller, 'member.role_changed', 'organization_members', p_user,
            jsonb_build_object('from', v_target_role, 'to', p_role_key));
end $$;

create function public.remove_member(p_org uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_caller uuid := auth.uid();
  v_caller_role text; v_target_role text;
begin
  if v_caller is null then raise exception 'Not authenticated'; end if;

  select r.key into v_target_role from public.organization_members m
    join public.roles r on r.id = m.role_id where m.organization_id = p_org and m.user_id = p_user;
  if v_target_role is null then raise exception 'Member not found'; end if;

  if v_caller <> p_user then
    if not private.has_permission(p_org, 'members.manage') then raise exception 'Not allowed'; end if;
    select r.key into v_caller_role from public.organization_members m
      join public.roles r on r.id = m.role_id where m.organization_id = p_org and m.user_id = v_caller;
    if v_caller_role <> 'owner' and private.role_rank(v_target_role) >= private.role_rank(v_caller_role) then
      raise exception 'You cannot remove a member of equal or higher rank';
    end if;
  end if;

  if v_target_role = 'owner' and (
    select count(*) from public.organization_members m join public.roles r on r.id = m.role_id
    where m.organization_id = p_org and r.key = 'owner') <= 1 then
    raise exception 'An organization must keep at least one owner';
  end if;

  delete from public.organization_members where organization_id = p_org and user_id = p_user;
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
    values (p_org, v_caller, case when v_caller = p_user then 'member.left' else 'member.removed' end,
            'organization_members', p_user, jsonb_build_object('role', v_target_role));
end $$;

revoke all on function public.change_member_role(uuid, uuid, text) from public, anon;
revoke all on function public.remove_member(uuid, uuid) from public, anon;
grant execute on function public.change_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
revoke all on function public.create_organization(text,text,text,text,text,public.activity_type[],text,text) from public, anon;
grant execute on function public.create_organization(text,text,text,text,text,public.activity_type[],text,text) to authenticated;
