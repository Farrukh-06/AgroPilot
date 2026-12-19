-- The invite page shows the role with the business type's own label (greenhouses rename admin/manager),
-- so return the role key and the organization's business type as well.
create or replace function public.get_invitation(p_token text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare v jsonb;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select jsonb_build_object('organization', o.name, 'role', r.name, 'role_key', r.key, 'business_type', p.business_type,
           'email', i.email,
           'valid', i.accepted_at is null and i.revoked_at is null and i.expires_at > now())
    into v
    from public.organization_invitations i
    join public.organizations o on o.id = i.organization_id
    join public.roles r on r.key = i.role_key
    left join public.organization_profiles p on p.organization_id = i.organization_id
   where i.token = p_token;
  return v;
end $function$;
