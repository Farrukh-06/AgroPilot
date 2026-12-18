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