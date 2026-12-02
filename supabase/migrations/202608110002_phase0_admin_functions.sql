begin;

create or replace function public.assign_class_staff(
  target_class_id uuid, lead_teacher_id uuid, assistant_ids uuid[] default '{}'::uuid[], actor_id uuid default auth.uid()
) returns void language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from public.profiles where auth_user_id=actor_id and role='admin' and status='active') then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if not exists(select 1 from public.profiles where auth_user_id=lead_teacher_id and role='teacher' and status='active') then
    raise exception 'invalid lead teacher' using errcode='23514';
  end if;
  if exists(select 1 from unnest(assistant_ids) a left join public.profiles p on p.auth_user_id=a where p.auth_user_id is null or p.role<>'teacher' or p.status<>'active') then
    raise exception 'invalid assistant' using errcode='23514';
  end if;
  delete from public.class_teacher_assignments where class_id=target_class_id;
  insert into public.class_teacher_assignments(class_id,teacher_user_id,staff_role,assigned_by)
    values(target_class_id,lead_teacher_id,'lead_teacher',actor_id);
  insert into public.class_teacher_assignments(class_id,teacher_user_id,staff_role,assigned_by)
    select target_class_id,a,'assistant',actor_id from unnest(assistant_ids) a where a<>lead_teacher_id;
  update public.classes set teacher_user_id=lead_teacher_id,updated_at=now() where id=target_class_id;
  if not found then raise exception 'class not found' using errcode='P0002'; end if;
  insert into public.audit_logs(actor_user_id,action,target_type,target_id,outcome,metadata)
    values(actor_id,'admin.class.assign','class',target_class_id::text,'success',jsonb_build_object('assistant_count',cardinality(assistant_ids)));
end $$;
revoke all on function public.assign_class_staff(uuid,uuid,uuid[],uuid) from public, anon, authenticated;
grant execute on function public.assign_class_staff(uuid,uuid,uuid[],uuid) to service_role;

create or replace function public.disable_account(target_user_id uuid, actor_id uuid default auth.uid()) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from public.profiles where auth_user_id=actor_id and role='admin' and status='active') then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if target_user_id=actor_id then raise exception 'cannot disable self' using errcode='23514'; end if;
  update public.profiles set status='disabled',updated_at=now()
    where auth_user_id=target_user_id and role='teacher';
  if not found then raise exception 'account not found' using errcode='P0002'; end if;
  update public.app_sessions set revoked_at=now() where auth_user_id=target_user_id and revoked_at is null;
  insert into public.audit_logs(actor_user_id,action,target_type,target_id,outcome) values(actor_id,'admin.account.disable','profile',target_user_id::text,'success');
end $$;
revoke all on function public.disable_account(uuid,uuid) from public, anon, authenticated;
grant execute on function public.disable_account(uuid,uuid) to service_role;

create or replace function public.prepare_teacher_password_reset(
  target_user_id uuid, actor_id uuid default auth.uid()
) returns void language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from public.profiles where auth_user_id=actor_id and role='admin' and status='active') then
    raise exception 'forbidden' using errcode='42501';
  end if;
  update public.profiles set must_change_password=true,updated_at=now()
    where auth_user_id=target_user_id and role='teacher';
  if not found then raise exception 'teacher not found' using errcode='P0002'; end if;
  update public.app_sessions set revoked_at=now()
    where auth_user_id=target_user_id and revoked_at is null;
end $$;
revoke all on function public.prepare_teacher_password_reset(uuid,uuid) from public, anon, authenticated;
grant execute on function public.prepare_teacher_password_reset(uuid,uuid) to service_role;

create or replace function public.complete_password_change(actor_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  update public.profiles set must_change_password=false,updated_at=now()
    where auth_user_id=actor_id and status='active';
  if not found then raise exception 'account not found' using errcode='P0002'; end if;
  update public.app_sessions set revoked_at=now()
    where auth_user_id=actor_id and revoked_at is null;
end $$;
revoke all on function public.complete_password_change(uuid) from public, anon, authenticated;
grant execute on function public.complete_password_change(uuid) to service_role;

commit;
