-- Invite-only registration for the pilot phase.
-- A new business can only be created with a signup invite made by a platform admin.
-- People invited into an existing business (organization_invitations) are not affected.
-- At launch an admin switches registration to 'open' and invites are no longer needed.

create table public.signup_invites (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  used_by uuid references auth.users(id) on delete set null,
  used_at timestamptz,
  organization_id uuid references public.organizations(id) on delete set null
);
alter table public.signup_invites enable row level security;
-- No policies: only the security-definer functions below read or change invites.
revoke all on public.signup_invites from anon, authenticated;

insert into private.platform_settings (key, value) values ('registration', '{"mode":"invite"}')
on conflict (key) do nothing;

create or replace function private.registration_mode()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select value->>'mode' from private.platform_settings where key = 'registration'), 'invite');
$$;
revoke all on function private.registration_mode() from public, anon, authenticated;

create or replace function private.normalize_invite(p text)
returns text language sql immutable set search_path = '' as $$
  select nullif(lower(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g')), '');
$$;

/** For the sign-up page: is registration open, and is this invite code usable? Reveals nothing else. */
create or replace function public.signup_status(p_code text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_code text := private.normalize_invite(p_code);
  v public.signup_invites;
  v_state text := 'none';
begin
  if v_code is not null then
    select * into v from public.signup_invites where code = v_code;
    v_state := case
      when not found then 'invalid'
      when v.revoked_at is not null then 'revoked'
      when v.used_by is not null then 'used'
      when v.expires_at < now() then 'expired'
      else 'valid' end;
  end if;
  return jsonb_build_object('mode', private.registration_mode(), 'invite', v_state);
end $$;
revoke all on function public.signup_status(text) from public;
grant execute on function public.signup_status(text) to anon, authenticated;

-- start_onboarding gains p_invite; the invite is checked and claimed in the same transaction that creates the business.
drop function public.start_onboarding(public.activity_type, text, text, text, text, text, text, text);
create function public.start_onboarding(p_business_type public.activity_type, p_name text, p_country text, p_region text, p_city text, p_phone text, p_currency text default 'AZN', p_locale text default 'az', p_invite text default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_user uuid := auth.uid();
  v_org uuid;
  v_slug text;
  v_res jsonb;
  v_code text;
  v_inv public.signup_invites;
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
    if exists (
      select 1 from public.organization_members m
        left join public.organization_profiles p on p.organization_id = m.organization_id
       where m.user_id = v_user and (p.organization_id is null or p.onboarding_completed_at is not null)
    ) then
      raise exception 'You already have an organization';
    end if;

    if private.registration_mode() = 'invite' and not private.is_platform_admin() then
      v_code := coalesce(private.normalize_invite(p_invite),
                         private.normalize_invite((select raw_user_meta_data->>'signup_invite' from auth.users where id = v_user)));
      if v_code is null then raise exception 'err.signup_invite_required'; end if;
      select * into v_inv from public.signup_invites where code = v_code for update;
      if not found or v_inv.revoked_at is not null or v_inv.expires_at < now() then
        raise exception 'err.signup_invite_invalid';
      end if;
      if v_inv.used_by is not null and v_inv.used_by <> v_user then raise exception 'err.signup_invite_used'; end if;
    end if;

    v_res := public.create_organization(p_name, p_country, p_city, p_phone, null,
                                        array[p_business_type], p_currency, coalesce(p_locale, 'az'));
    v_org := (v_res->>'id')::uuid;
    v_slug := v_res->>'slug';
    insert into public.organization_profiles (organization_id, business_type, region)
    values (v_org, p_business_type, nullif(trim(p_region), ''));

    if v_inv.id is not null then
      update public.signup_invites set used_by = v_user, used_at = now(), organization_id = v_org where id = v_inv.id;
    end if;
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
end $function$;
revoke all on function public.start_onboarding(public.activity_type, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.start_onboarding(public.activity_type, text, text, text, text, text, text, text, text) to authenticated;

-- ---------- admin ----------

create or replace function public.admin_signup_invites()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  return jsonb_build_object(
    'mode', private.registration_mode(),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'code', i.code, 'note', i.note, 'created_at', i.created_at, 'expires_at', i.expires_at,
        'revoked_at', i.revoked_at, 'used_at', i.used_at,
        'used_email', (select u.email from auth.users u where u.id = i.used_by),
        'org_name', o.name, 'org_slug', o.slug, 'org_id', o.id
      ) order by i.created_at desc)
      from public.signup_invites i left join public.organizations o on o.id = i.organization_id), '[]'::jsonb));
end $$;

create or replace function public.admin_create_signup_invite(p_note text, p_days int default 14)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_code text;
begin
  perform private.require_platform_admin();
  if p_days is null or p_days < 1 or p_days > 90 then raise exception 'err.out_of_range'; end if;
  loop
    v_code := encode(extensions.gen_random_bytes(6), 'hex');
    exit when not exists (select 1 from public.signup_invites where code = v_code);
  end loop;
  insert into public.signup_invites (code, note, created_by, expires_at)
  values (v_code, nullif(left(trim(coalesce(p_note, '')), 120), ''), auth.uid(), now() + make_interval(days => p_days));
  return jsonb_build_object('code', v_code);
end $$;

create or replace function public.admin_revoke_signup_invite(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  update public.signup_invites set revoked_at = now() where id = p_id and used_by is null and revoked_at is null;
  if not found then raise exception 'Not found'; end if;
end $$;

create or replace function public.admin_set_registration_mode(p_mode text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  if p_mode not in ('invite', 'open') then raise exception 'err.out_of_range'; end if;
  insert into private.platform_settings (key, value, updated_at) values ('registration', jsonb_build_object('mode', p_mode), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;

revoke all on function public.admin_signup_invites() from public, anon;
revoke all on function public.admin_create_signup_invite(text, int) from public, anon;
revoke all on function public.admin_revoke_signup_invite(uuid) from public, anon;
revoke all on function public.admin_set_registration_mode(text) from public, anon;
grant execute on function public.admin_signup_invites() to authenticated;
grant execute on function public.admin_create_signup_invite(text, int) to authenticated;
grant execute on function public.admin_revoke_signup_invite(uuid) to authenticated;
grant execute on function public.admin_set_registration_mode(text) to authenticated;
