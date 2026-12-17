-- Manual billing: the platform admin records payments received by bank transfer / cash,
-- each payment extends the business's paid-until date. Every new business starts with a 14-day trial.
-- Businesses can read their own subscription and payment history; only platform admins change them.

create table if not exists public.organization_subscriptions (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  plan text not null default 'trial' check (plan in ('trial', 'starter', 'pro', 'custom', 'free')),
  monthly_price numeric(10,2) check (monthly_price is null or monthly_price >= 0),
  trial_ends_on date not null,
  paid_until date,
  notes text check (char_length(notes) <= 1000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table if not exists public.billing_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  amount numeric(10,2) not null check (amount > 0),
  paid_on date not null,
  months int not null check (months between 1 and 36),
  plan text not null check (plan in ('starter', 'pro', 'custom', 'free')),
  period_from date not null,
  period_to date not null check (period_to >= period_from),
  prev_paid_until date,
  prev_plan text,
  method text not null default 'bank' check (method in ('bank', 'cash', 'card', 'other')),
  note text check (char_length(note) <= 500),
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists billing_payments_org_idx on public.billing_payments (organization_id, created_at desc);

alter table public.organization_subscriptions enable row level security;
alter table public.billing_payments enable row level security;
revoke all on public.organization_subscriptions, public.billing_payments from anon;
revoke insert, update, delete on public.organization_subscriptions, public.billing_payments from authenticated;
grant select on public.organization_subscriptions, public.billing_payments to authenticated;

drop policy if exists org_subscriptions_sel on public.organization_subscriptions;
create policy org_subscriptions_sel on public.organization_subscriptions for select to authenticated
  using (private.is_org_member(organization_id));
drop policy if exists billing_payments_sel on public.billing_payments;
create policy billing_payments_sel on public.billing_payments for select to authenticated
  using (private.has_permission(organization_id, 'org.manage'));

-- Platform-wide settings (payment instructions shown to businesses).
create table if not exists private.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
revoke all on private.platform_settings from public, anon, authenticated;
insert into private.platform_settings (key, value) values
  ('billing', jsonb_build_object('phone', '', 'instructions', 'Ödəniş üçün bizimlə əlaqə saxlayın.'))
on conflict do nothing;

-- New businesses: 14-day trial.
create or replace function private.create_subscription() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.organization_subscriptions (organization_id, trial_ends_on)
  values (new.id, (now() at time zone 'Asia/Baku')::date + 14)
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists organizations_subscription on public.organizations;
create trigger organizations_subscription after insert on public.organizations
  for each row execute function private.create_subscription();

-- Existing businesses: a fresh 14-day trial from today.
insert into public.organization_subscriptions (organization_id, trial_ends_on)
select id, (now() at time zone 'Asia/Baku')::date + 14 from public.organizations
on conflict do nothing;

-- ---------- for businesses ----------
create or replace function public.billing_contact() returns jsonb
language sql stable security definer set search_path = '' as $$
  select value from private.platform_settings where key = 'billing' and auth.uid() is not null;
$$;
revoke all on function public.billing_contact() from public, anon;
grant execute on function public.billing_contact() to authenticated;

-- ---------- for platform admins ----------
create or replace function private.require_platform_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Not allowed' using errcode = '42501'; end if;
  return auth.uid();
end $$;
revoke all on function private.require_platform_admin() from public, anon;

create or replace function public.admin_billing() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform private.require_platform_admin();
  select jsonb_build_object(
    'today', (now() at time zone 'Asia/Baku')::date,
    'settings', (select value from private.platform_settings where key = 'billing'),
    'organizations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'name', o.name, 'slug', o.slug, 'created_at', o.created_at,
        'business_type', p.business_type, 'region', p.region, 'contact_phone', o.contact_phone,
        'owner_email', (select u.email from public.organization_members m join public.roles r on r.id = m.role_id
                          join auth.users u on u.id = m.user_id
                         where m.organization_id = o.id and r.key = 'owner' order by m.created_at limit 1),
        'plan', s.plan, 'monthly_price', s.monthly_price, 'trial_ends_on', s.trial_ends_on, 'paid_until', s.paid_until, 'notes', s.notes,
        'total_paid', coalesce((select sum(b.amount) from public.billing_payments b where b.organization_id = o.id), 0),
        'payments', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'amount', b.amount, 'paid_on', b.paid_on, 'months', b.months,
                        'plan', b.plan, 'period_from', b.period_from, 'period_to', b.period_to, 'method', b.method, 'note', b.note, 'created_at', b.created_at)
                        order by b.created_at desc, b.period_to desc)
                      from public.billing_payments b where b.organization_id = o.id), '[]'::jsonb)
      ) order by o.created_at desc)
        from public.organizations o
        join public.organization_subscriptions s on s.organization_id = o.id
        left join public.organization_profiles p on p.organization_id = o.id
    ), '[]'::jsonb)
  ) into v;
  return v;
end $$;

create or replace function public.admin_update_subscription(p_org uuid, p_plan text, p_price numeric,
  p_trial_ends_on date, p_paid_until date, p_notes text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  v_user := private.require_platform_admin();
  if p_plan not in ('trial', 'starter', 'pro', 'custom', 'free') then raise exception 'Invalid plan'; end if;
  if p_trial_ends_on is null then raise exception 'Date is required'; end if;
  update public.organization_subscriptions
     set plan = p_plan, monthly_price = p_price, trial_ends_on = p_trial_ends_on, paid_until = p_paid_until,
         notes = nullif(trim(coalesce(p_notes, '')), ''), updated_at = now(), updated_by = v_user
   where organization_id = p_org;
  if not found then raise exception 'Not found'; end if;
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'billing.subscription_updated', 'organization_subscriptions', p_org,
          jsonb_build_object('plan', p_plan, 'price', p_price, 'trial_ends_on', p_trial_ends_on, 'paid_until', p_paid_until));
end $$;

-- A payment covers `months` months starting the day after the current paid / trial period ends
-- (or from the payment date if that period already ended).
create or replace function public.admin_record_billing_payment(p_org uuid, p_amount numeric, p_months int, p_paid_on date,
  p_plan text, p_method text default 'bank', p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid; s public.organization_subscriptions; v_from date; v_to date; v_id uuid;
begin
  v_user := private.require_platform_admin();
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be positive'; end if;
  if p_months is null or p_months < 1 or p_months > 36 then raise exception 'Invalid months'; end if;
  if p_paid_on is null then raise exception 'Date is required'; end if;
  if p_plan not in ('starter', 'pro', 'custom', 'free') then raise exception 'Invalid plan'; end if;
  if p_method not in ('bank', 'cash', 'card', 'other') then raise exception 'Invalid method'; end if;
  select * into s from public.organization_subscriptions where organization_id = p_org for update;
  if not found then raise exception 'Not found'; end if;

  v_from := greatest(coalesce(s.paid_until, s.trial_ends_on) + 1, p_paid_on);
  v_to := (v_from + make_interval(months => p_months))::date - 1;
  insert into public.billing_payments (organization_id, amount, paid_on, months, plan, period_from, period_to,
    prev_paid_until, prev_plan, method, note, recorded_by)
  values (p_org, round(p_amount, 2), p_paid_on, p_months, p_plan, v_from, v_to, s.paid_until, s.plan, p_method,
    nullif(trim(coalesce(p_note, '')), ''), v_user)
  returning id into v_id;
  update public.organization_subscriptions
     set paid_until = v_to, plan = p_plan,
         monthly_price = coalesce(monthly_price, round(p_amount / p_months, 2)),
         updated_at = now(), updated_by = v_user
   where organization_id = p_org;
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (p_org, v_user, 'billing.payment_recorded', 'billing_payments', v_id,
          jsonb_build_object('amount', p_amount, 'months', p_months, 'from', v_from, 'to', v_to));
  return jsonb_build_object('id', v_id, 'period_from', v_from, 'period_to', v_to);
end $$;

-- Undo a mistaken entry: only the latest payment of a business, restoring the previous paid-until date and plan.
create or replace function public.admin_delete_billing_payment(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid; b public.billing_payments;
begin
  v_user := private.require_platform_admin();
  select * into b from public.billing_payments where id = p_id;
  if not found then raise exception 'Not found'; end if;
  perform 1 from public.organization_subscriptions where organization_id = b.organization_id for update;
  if exists (select 1 from public.billing_payments x where x.organization_id = b.organization_id and x.id <> b.id
               and (x.period_to > b.period_to or x.created_at > b.created_at)) then
    raise exception 'Only the latest payment can be deleted';
  end if;
  delete from public.billing_payments where id = p_id;
  update public.organization_subscriptions
     set paid_until = b.prev_paid_until, plan = coalesce(b.prev_plan, plan), updated_at = now(), updated_by = v_user
   where organization_id = b.organization_id;
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (b.organization_id, v_user, 'billing.payment_deleted', 'billing_payments', p_id,
          jsonb_build_object('amount', b.amount, 'months', b.months, 'restored_paid_until', b.prev_paid_until));
end $$;

create or replace function public.admin_update_billing_settings(p_phone text, p_instructions text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  insert into private.platform_settings (key, value, updated_at)
  values ('billing', jsonb_build_object('phone', left(trim(coalesce(p_phone, '')), 40), 'instructions', left(trim(coalesce(p_instructions, '')), 1000)), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;

revoke all on function public.admin_billing(), public.admin_update_subscription(uuid, text, numeric, date, date, text),
  public.admin_record_billing_payment(uuid, numeric, int, date, text, text, text), public.admin_delete_billing_payment(uuid),
  public.admin_update_billing_settings(text, text) from public, anon;
grant execute on function public.admin_billing(), public.admin_update_subscription(uuid, text, numeric, date, date, text),
  public.admin_record_billing_payment(uuid, numeric, int, date, text, text, text), public.admin_delete_billing_payment(uuid),
  public.admin_update_billing_settings(text, text) to authenticated;
