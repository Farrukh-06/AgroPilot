-- Cancelling ("Ləğv et") undoes money and stock, so only roles with finance.write
-- (owner, admin, manager) may do it. Staff can record operations but not undo them.
-- Patches the existing cancel_record body in place: one extra check right after authentication.
do $mig$
declare v_def text;
begin
  select pg_get_functiondef('public.cancel_record(uuid,text,uuid)'::regprocedure) into v_def;
  if position('err.cancel_manager_only' in v_def) = 0 then
    v_def := replace(v_def,
      'if v_user is null then raise exception ''Not authenticated''; end if;',
      'if v_user is null then raise exception ''Not authenticated''; end if;
  if not private.has_permission(p_org, ''finance.write'') then raise exception ''err.cancel_manager_only''; end if;');
    if position('err.cancel_manager_only' in v_def) = 0 then raise exception 'cancel_record patch point not found'; end if;
    execute v_def;
  end if;
end $mig$;
