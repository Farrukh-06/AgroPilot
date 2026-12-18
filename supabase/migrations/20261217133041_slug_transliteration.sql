-- Business slugs dropped every non-ASCII letter, so "Gülçülük" became "g-l-l-k".
-- Transliterate Azerbaijani (Latin), Turkish, Russian Cyrillic and common accented letters first.

create or replace function private.slugify(p text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  s text := coalesce(p, '');
begin
  -- Latin letters with marks; done before lower() so İ/I never turn into a dotted-i sequence.
  s := translate(s,
    'ƏəÇçĞğİIıÖöŞşÜüÂâÎîÛûÁáÀàÄäÃãÅåÉéÈèÊêËëÍíÌìÏïÓóÒòÔôÕõÚúÙùÑñ',
    'eeccggiiioossuuaaiiuuaaaaaaaaaaeeeeeeeeiiiiiioooooooouuuunn');
  s := lower(s);
  -- Russian / Cyrillic: multi-letter sounds first, then single letters; ъ and ь are dropped.
  s := replace(s, 'щ', 'shch');
  s := replace(s, 'ж', 'zh');
  s := replace(s, 'ч', 'ch');
  s := replace(s, 'ш', 'sh');
  s := replace(s, 'ю', 'yu');
  s := replace(s, 'я', 'ya');
  s := replace(s, 'ё', 'yo');
  s := replace(s, 'ц', 'ts');
  s := replace(s, 'х', 'kh');
  s := translate(s, 'абвгдезийклмнопрстуфыэәғөүһҹјъь', 'abvgdeziyklmnoprstufyeegouhcj');
  -- Apostrophes join words ("Əli's" → "elis"); everything else non-alphanumeric becomes one dash.
  s := regexp_replace(s, '[''’`ʼ]', '', 'g');
  s := regexp_replace(s, '[^a-z0-9]+', '-', 'g');
  return trim(both '-' from s);
end $$;

revoke all on function private.slugify(text) from public;

create or replace function public.create_organization(p_name text, p_country text, p_city text, p_phone text, p_email text, p_activities public.activity_type[], p_currency text default 'AZN', p_locale text default 'en')
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
  v_slug := trim(both '-' from left(private.slugify(p_name), 40));
  if v_slug = '' then v_slug := 'org'; end if;
  v_slug := v_slug || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6);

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
end $function$;
