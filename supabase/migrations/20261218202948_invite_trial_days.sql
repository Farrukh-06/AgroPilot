-- An invite can give a longer (or shorter) free trial than the default 14 days.
alter table public.signup_invites add column trial_days integer check (trial_days is null or trial_days between 1 and 365);

create or replace function public.start_onboarding(p_business_type activity_type, p_name text, p_country text, p_region text, p_city text, p_phone text, p_currency text DEFAULT 'AZN'::text, p_locale text DEFAULT 'az'::text, p_invite text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      -- Trial length chosen for this invite (otherwise the default from create_subscription stays).
      if v_inv.trial_days is not null then
        update public.organization_subscriptions
           set trial_ends_on = (now() at time zone 'Asia/Baku')::date + v_inv.trial_days,
               notes = concat_ws(' ', nullif(notes, ''), format('Dəvət kodu ilə %s gün pulsuz sınaq.', v_inv.trial_days))
         where organization_id = v_org and plan = 'trial';
      end if;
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
