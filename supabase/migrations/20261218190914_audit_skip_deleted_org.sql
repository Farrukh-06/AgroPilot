-- When a whole business is deleted (admin_delete_user), its rows are removed by cascade after the business itself;
-- there is nothing left to audit then, and an audit row would point to a business that no longer exists.
create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not exists (select 1 from public.organizations where id = old.organization_id) then
    return coalesce(new, old);
  end if;
  insert into public.audit_logs (organization_id, user_id, action, table_name, record_id, metadata)
  values (old.organization_id, auth.uid(), tg_table_name || '.' || lower(tg_op), tg_table_name, old.id, to_jsonb(old));
  return coalesce(new, old);
end $function$;
