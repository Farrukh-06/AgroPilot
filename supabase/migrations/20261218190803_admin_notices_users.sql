-- Platform admin: warnings to businesses (shown as a popup and on the overview) and deleting accounts.

create table public.platform_notices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade, -- null = every business
  kind text not null check (kind in ('payment', 'warning', 'info')),
  title text not null check (length(title) between 1 and 120),
  body text not null check (length(body) between 1 and 2000),
  expires_on date,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index platform_notices_org on public.platform_notices (organization_id, created_at desc);
create index platform_notices_created_by on public.platform_notices (created_by);

create table public.platform_notice_reads (
  notice_id uuid not null references public.platform_notices(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notice_id, user_id)
);
create index platform_notice_reads_user on public.platform_notice_reads (user_id);

alter table public.platform_notices enable row level security;
alter table public.platform_notice_reads enable row level security;
-- Members see the notices for their businesses and the ones sent to everyone.
create policy platform_notices_select on public.platform_notices for select to authenticated using (
  organization_id is null
  or exists (select 1 from public.organization_members m where m.organization_id = platform_notices.organization_id and m.user_id = (select auth.uid()))
);
create policy platform_notice_reads_select on public.platform_notice_reads for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.platform_notices, public.platform_notice_reads from anon, authenticated;
grant select on public.platform_notices, public.platform_notice_reads to authenticated;

-- The user closes the popup.
create or replace function public.mark_notice_read(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.platform_notices n where n.id = p_id and (n.organization_id is null
      or exists (select 1 from public.organization_members m where m.organization_id = n.organization_id and m.user_id = auth.uid()))
  ) then raise exception 'Not found'; end if;
  insert into public.platform_notice_reads (notice_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
end $$;

create or replace function public.admin_send_notice(p_org uuid, p_kind text, p_title text, p_body text, p_expires date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := private.require_platform_admin(); v_id uuid;
begin
  if p_org is not null and not exists (select 1 from public.organizations where id = p_org) then raise exception 'Not found'; end if;
  insert into public.platform_notices (organization_id, kind, title, body, expires_on, created_by)
  values (p_org, p_kind, btrim(p_title), btrim(p_body), p_expires, v_admin) returning id into v_id;
  return v_id;
end $$;

create or replace function public.admin_delete_notice(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  delete from public.platform_notices where id = p_id;
  if not found then raise exception 'Not found'; end if;
end $$;

-- Every account with its businesses, plus the notices that were sent.
create or replace function public.admin_users() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  return jsonb_build_object(
    'users', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', u.id, 'email', u.email, 'name', u.raw_user_meta_data->>'full_name',
        'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at, 'confirmed', u.email_confirmed_at is not null,
        'is_admin', exists (select 1 from private.platform_admins a where a.email = lower(u.email)),
        'orgs', coalesce((
          select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'slug', o.slug, 'role', r.key,
            'members', (select count(*) from public.organization_members mm where mm.organization_id = o.id)) order by o.created_at)
          from public.organization_members m join public.organizations o on o.id = m.organization_id join public.roles r on r.id = m.role_id
          where m.user_id = u.id), '[]'::jsonb)
      ) order by u.created_at desc)
      from auth.users u), '[]'::jsonb),
    'notices', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id, 'org_id', n.organization_id, 'org', o.name, 'kind', n.kind, 'title', n.title, 'body', n.body,
        'expires_on', n.expires_on, 'created_at', n.created_at,
        'reads', (select count(*) from public.platform_notice_reads rd where rd.notice_id = n.id)
      ) order by n.created_at desc)
      from public.platform_notices n left join public.organizations o on o.id = n.organization_id), '[]'::jsonb)
  );
end $$;

-- Who deleted which account (not reachable through the API).
create table private.deleted_accounts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  email text not null,
  deleted_by uuid,
  details jsonb not null default '{}',
  deleted_at timestamptz not null default now()
);

-- Deletes an account. Businesses where it is the only member are deleted with all their data;
-- in shared businesses the membership is removed (refused when it is the only owner).
create or replace function public.admin_delete_user(p_user uuid, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := private.require_platform_admin();
  v_email text;
  v_org record;
  v_heir uuid;
  v_deleted text[] := '{}';
  v_left text[] := '{}';
begin
  select email into v_email from auth.users where id = p_user;
  if v_email is null then raise exception 'Not found'; end if;
  if lower(btrim(coalesce(p_email, ''))) <> lower(v_email) then raise exception 'Email mismatch'; end if;
  if p_user = v_admin or exists (select 1 from private.platform_admins a where a.email = lower(v_email)) then
    raise exception 'Cannot delete an admin';
  end if;

  for v_org in
    select o.id, o.name, o.created_by,
      (select count(*) from public.organization_members mm where mm.organization_id = o.id) as members
    from public.organizations o
    where o.id in (select organization_id from public.organization_members where user_id = p_user) or o.created_by = p_user
  loop
    if v_org.members <= 1 and not exists (select 1 from public.organization_members where organization_id = v_org.id and user_id <> p_user) then
      delete from public.organizations where id = v_org.id;
      v_deleted := v_deleted || v_org.name;
    else
      v_heir := null;
      select m.user_id into v_heir from public.organization_members m join public.roles r on r.id = m.role_id
       where m.organization_id = v_org.id and m.user_id <> p_user and r.key = 'owner' order by m.created_at limit 1;
      if v_heir is null then raise exception 'Only owner'; end if;
      if v_org.created_by = p_user then update public.organizations set created_by = v_heir where id = v_org.id; end if;
      delete from public.organization_members where organization_id = v_org.id and user_id = p_user;
      v_left := v_left || v_org.name;
    end if;
  end loop;

  insert into private.deleted_accounts (user_id, email, deleted_by, details)
  values (p_user, v_email, v_admin, jsonb_build_object('deleted_orgs', v_deleted, 'left_orgs', v_left));

  delete from auth.users where id = p_user;
  return jsonb_build_object('email', v_email, 'deleted_orgs', to_jsonb(v_deleted), 'left_orgs', to_jsonb(v_left));
end $$;

revoke all on function public.mark_notice_read(uuid), public.admin_send_notice(uuid, text, text, text, date), public.admin_delete_notice(uuid),
  public.admin_users(), public.admin_delete_user(uuid, text) from public, anon;
grant execute on function public.mark_notice_read(uuid), public.admin_send_notice(uuid, text, text, text, date), public.admin_delete_notice(uuid),
  public.admin_users(), public.admin_delete_user(uuid, text) to authenticated;
