-- Platform admin dashboard: aggregate usage numbers for the AgroPilot owner.
-- Admins are listed by e-mail; access needs a signed-in account with that e-mail confirmed.
-- The RPC returns counts and dates only — never amounts, products, or the businesses' own customers.

create table if not exists private.platform_admins (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);
revoke all on private.platform_admins from public, anon, authenticated;

insert into private.platform_admins (email) values ('farrukhhaydarli@gmail.com') on conflict do nothing;

create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from auth.users u
      join private.platform_admins a on a.email = lower(u.email)
     where u.id = auth.uid() and u.email_confirmed_at is not null
  );
$$;
revoke all on function private.is_platform_admin() from public, anon;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select private.is_platform_admin(); $$;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_result jsonb;
begin
  if not private.is_platform_admin() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  with
  act as (
    select organization_id, created_at from public.sales
    union all select organization_id, created_at from public.purchases
    union all select organization_id, created_at from public.expenses
    union all select organization_id, created_at from public.stock_movements
    union all select organization_id, created_at from public.payments
    union all select organization_id, created_at from public.products
    union all select organization_id, created_at from public.harvests
  ),
  last_act as (select organization_id, max(created_at) as last_at from act group by organization_id),
  orgs as (
    select o.id, o.name, o.slug, o.city, o.created_at,
           coalesce(p.business_type, 'other') as business_type, p.region, p.onboarding_completed_at,
           (select u.email from public.organization_members m join public.roles r on r.id = m.role_id join auth.users u on u.id = m.user_id
             where m.organization_id = o.id and r.key = 'owner' order by m.created_at limit 1) as owner_email,
           o.contact_phone,
           (select count(*) from public.organization_members m where m.organization_id = o.id) as members,
           (select max(u.last_sign_in_at) from public.organization_members m join auth.users u on u.id = m.user_id where m.organization_id = o.id) as last_sign_in,
           (select count(*) from public.products x where x.organization_id = o.id) as products,
           (select count(*) from public.sales x where x.organization_id = o.id and not x.is_opening) as sales,
           (select count(*) from public.purchases x where x.organization_id = o.id and not x.is_opening) as purchases,
           (select count(*) from public.expenses x where x.organization_id = o.id and x.source_type = 'manual') as expenses,
           (select count(*) from public.customers x where x.organization_id = o.id) as customers,
           (select count(*) from public.suppliers x where x.organization_id = o.id) as suppliers,
           (select count(*) from public.payments x where x.organization_id = o.id) as payments,
           (select count(*) from public.sales x where x.organization_id = o.id and x.is_opening)
             + (select count(*) from public.purchases x where x.organization_id = o.id and x.is_opening) as opening_debts,
           (select count(*) from public.harvests x where x.organization_id = o.id) as harvests,
           (select count(*) from public.stock_movements x where x.organization_id = o.id) as movements,
           (select count(*) from public.organization_invitations x where x.organization_id = o.id) as invites,
           la.last_at as last_activity
      from public.organizations o
      left join public.organization_profiles p on p.organization_id = o.id
      left join last_act la on la.organization_id = o.id
  ),
  users as (
    select u.id, u.created_at, u.email_confirmed_at, u.last_sign_in_at,
           exists (select 1 from public.organization_members m where m.user_id = u.id) as has_org
      from auth.users u
  ),
  days as (select generate_series((v_now at time zone 'Asia/Baku')::date - 29, (v_now at time zone 'Asia/Baku')::date, interval '1 day')::date as d)
  select jsonb_build_object(
    'generated_at', v_now,
    'totals', jsonb_build_object(
      'users', (select count(*) from users),
      'users_confirmed', (select count(*) from users where email_confirmed_at is not null),
      'users_without_org', (select count(*) from users where email_confirmed_at is not null and not has_org),
      'orgs', (select count(*) from orgs),
      'orgs_onboarded', (select count(*) from orgs where onboarding_completed_at is not null),
      'active_7d', (select count(*) from orgs where last_activity >= v_now - interval '7 days'),
      'active_30d', (select count(*) from orgs where last_activity >= v_now - interval '30 days'),
      'signed_in_7d', (select count(*) from users where last_sign_in_at >= v_now - interval '7 days'),
      'new_users_7d', (select count(*) from users where created_at >= v_now - interval '7 days'),
      'new_orgs_7d', (select count(*) from orgs where created_at >= v_now - interval '7 days')
    ),
    'funnel', jsonb_build_array(
      jsonb_build_object('step', 'Qeydiyyat', 'n', (select count(*) from users)),
      jsonb_build_object('step', 'E-poçtu təsdiqlədi', 'n', (select count(*) from users where email_confirmed_at is not null)),
      jsonb_build_object('step', 'Biznes yaratdı', 'n', (select count(*) from orgs)),
      jsonb_build_object('step', 'Quraşdırmanı bitirdi', 'n', (select count(*) from orgs where onboarding_completed_at is not null)),
      jsonb_build_object('step', 'Məhsul əlavə etdi', 'n', (select count(*) from orgs where products > 0)),
      jsonb_build_object('step', 'İlk satış / alış', 'n', (select count(*) from orgs where sales + purchases > 0)),
      jsonb_build_object('step', 'Son 7 gündə aktiv', 'n', (select count(*) from orgs where last_activity >= v_now - interval '7 days'))
    ),
    'features', jsonb_build_array(
      jsonb_build_object('feature', 'Məhsullar', 'orgs', (select count(*) from orgs where products > 0), 'records', (select coalesce(sum(products), 0) from orgs)),
      jsonb_build_object('feature', 'Satışlar', 'orgs', (select count(*) from orgs where sales > 0), 'records', (select coalesce(sum(sales), 0) from orgs)),
      jsonb_build_object('feature', 'Satınalmalar', 'orgs', (select count(*) from orgs where purchases > 0), 'records', (select coalesce(sum(purchases), 0) from orgs)),
      jsonb_build_object('feature', 'Xərclər (əl ilə)', 'orgs', (select count(*) from orgs where expenses > 0), 'records', (select coalesce(sum(expenses), 0) from orgs)),
      jsonb_build_object('feature', 'Müştərilər', 'orgs', (select count(*) from orgs where customers > 0), 'records', (select coalesce(sum(customers), 0) from orgs)),
      jsonb_build_object('feature', 'Təchizatçılar', 'orgs', (select count(*) from orgs where suppliers > 0), 'records', (select coalesce(sum(suppliers), 0) from orgs)),
      jsonb_build_object('feature', 'Ödənişlər', 'orgs', (select count(*) from orgs where payments > 0), 'records', (select coalesce(sum(payments), 0) from orgs)),
      jsonb_build_object('feature', 'Köhnə borclar', 'orgs', (select count(*) from orgs where opening_debts > 0), 'records', (select coalesce(sum(opening_debts), 0) from orgs)),
      jsonb_build_object('feature', 'Ehtiyat hərəkətləri', 'orgs', (select count(*) from orgs where movements > 0), 'records', (select coalesce(sum(movements), 0) from orgs)),
      jsonb_build_object('feature', 'Məhsul yığımı', 'orgs', (select count(*) from orgs where harvests > 0), 'records', (select coalesce(sum(harvests), 0) from orgs)),
      jsonb_build_object('feature', 'Komanda dəvətləri', 'orgs', (select count(*) from orgs where invites > 0), 'records', (select coalesce(sum(invites), 0) from orgs))
    ),
    'business_types', (select coalesce(jsonb_agg(jsonb_build_object('type', business_type, 'n', n) order by n desc), '[]'::jsonb)
                         from (select business_type, count(*) n from orgs group by 1) t),
    'regions', (select coalesce(jsonb_agg(jsonb_build_object('region', region, 'n', n) order by n desc), '[]'::jsonb)
                  from (select coalesce(nullif(region, ''), '—') as region, count(*) n from orgs group by 1) t),
    'signups', (select jsonb_agg(jsonb_build_object('day', d,
                   'users', (select count(*) from users where (created_at at time zone 'Asia/Baku')::date = d),
                   'orgs', (select count(*) from orgs where (created_at at time zone 'Asia/Baku')::date = d)) order by d) from days),
    'organizations', (select coalesce(jsonb_agg(to_jsonb(o) - 'id' order by coalesce(o.last_activity, o.created_at) desc), '[]'::jsonb) from orgs o)
  ) into v_result;

  return v_result;
end;
$$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;
