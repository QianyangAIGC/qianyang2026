begin;

alter table public.courseware add column if not exists lesson_id uuid references public.lessons(id) on delete set null;
create unique index if not exists one_courseware_per_lesson on public.courseware(lesson_id) where lesson_id is not null;
alter table public.lesson_publications add column if not exists courseware_version integer;

create table if not exists public.courseware_versions (
  id uuid primary key default gen_random_uuid(),
  courseware_id uuid not null references public.courseware(id) on delete cascade,
  version integer not null,
  snapshot_json jsonb not null,
  created_by uuid not null references public.profiles(auth_user_id),
  created_at timestamptz not null default now(),
  unique(courseware_id,version)
);
create table if not exists public.publication_history (
  id bigint generated always as identity primary key,
  class_id uuid not null references public.classes(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete set null,
  previous_lesson_id uuid references public.lessons(id) on delete set null,
  action text not null check(action in ('publish','rollback')),
  actor_user_id uuid not null references public.profiles(auth_user_id),
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  unique(actor_user_id,idempotency_key,class_id)
);

alter table public.courseware_versions enable row level security;
alter table public.courseware_versions force row level security;
alter table public.publication_history enable row level security;
alter table public.publication_history force row level security;

drop policy if exists courseware_versions_owner on public.courseware_versions;
create policy courseware_versions_owner on public.courseware_versions for select to authenticated using (
  public.is_admin() or exists(select 1 from public.courseware c where c.id=courseware_id and c.owner_teacher_id=auth.uid())
);
drop policy if exists publication_history_staff on public.publication_history;
create policy publication_history_staff on public.publication_history for select to authenticated using(public.can_access_class(class_id));

create or replace function public.save_courseware_document(
  target_courseware_id uuid, expected_version integer, document jsonb, actor_id uuid
) returns integer language plpgsql security definer set search_path=public as $$
declare next_version integer; slide jsonb; element jsonb; sid uuid; eid uuid;
begin
  if not exists(select 1 from public.courseware where id=target_courseware_id and owner_teacher_id=actor_id) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if jsonb_typeof(document->'slides') <> 'array' or jsonb_array_length(document->'slides') > 200 then
    raise exception 'invalid document' using errcode='22023';
  end if;
  update public.courseware set
    title=left(coalesce(document->>'title',title),200), theme_json=coalesce(document->'theme','{}'::jsonb),
    current_version=current_version+1, updated_at=now()
  where id=target_courseware_id and current_version=expected_version
  returning current_version into next_version;
  if next_version is null then raise exception 'version_conflict' using errcode='40001'; end if;

  delete from public.slides where courseware_id=target_courseware_id;
  for slide in select value from jsonb_array_elements(document->'slides') loop
    sid=coalesce(nullif(slide->>'id','')::uuid,gen_random_uuid());
    insert into public.slides(id,courseware_id,sort_order,background_json,notes)
      values(sid,target_courseware_id,coalesce((slide->>'sortOrder')::integer,0),coalesce(slide->'background','{}'::jsonb),left(slide->>'notes',5000));
    if jsonb_typeof(slide->'elements')='array' then
      for element in select value from jsonb_array_elements(slide->'elements') loop
        eid=coalesce(nullif(element->>'id','')::uuid,gen_random_uuid());
        insert into public.slide_elements(id,slide_id,type,content_json,style_json,position_json,z_index)
          values(eid,sid,left(element->>'type',40),coalesce(element->'content','{}'::jsonb),coalesce(element->'style','{}'::jsonb),coalesce(element->'position','{}'::jsonb),coalesce((element->>'zIndex')::integer,0));
      end loop;
    end if;
  end loop;
  insert into public.courseware_versions(courseware_id,version,snapshot_json,created_by) values(target_courseware_id,next_version,document,actor_id);
  insert into public.teaching_actions(action,teacher_user_id,resource_type,resource_id,metadata)
    values('courseware_saved',actor_id,'courseware',target_courseware_id,jsonb_build_object('version',next_version));
  return next_version;
end $$;
revoke all on function public.save_courseware_document(uuid,integer,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.save_courseware_document(uuid,integer,jsonb,uuid) to service_role;

create or replace function public.publish_lesson_to_classes(
  target_lesson_id uuid, target_class_ids uuid[], actor_id uuid, request_key uuid
) returns jsonb language plpgsql security definer set search_path=public as $$
declare cid uuid; previous_id uuid; lesson_course_id uuid; published_version integer; result jsonb='[]'::jsonb;
begin
  if cardinality(target_class_ids) is null or cardinality(target_class_ids)=0 or cardinality(target_class_ids)>50 then raise exception 'invalid classes' using errcode='22023'; end if;
  if not exists(select 1 from public.lessons where id=target_lesson_id and owner_teacher_id=actor_id) then raise exception 'forbidden lesson' using errcode='42501'; end if;
  select course_id into lesson_course_id from public.lessons where id=target_lesson_id;
  if not exists(select 1 from public.courseware where lesson_id=target_lesson_id and owner_teacher_id=actor_id) then raise exception 'courseware required' using errcode='23514'; end if;
  select current_version into published_version from public.courseware
    where lesson_id=target_lesson_id and owner_teacher_id=actor_id;
  foreach cid in array target_class_ids loop
    if not exists(select 1 from public.class_teacher_assignments where class_id=cid and teacher_user_id=actor_id) then raise exception 'forbidden class' using errcode='42501'; end if;
    if exists(
      select 1 from public.classes c join public.class_types ct on ct.id=c.class_type_id
      where c.id=cid and ct.course_id<>lesson_course_id
    ) then raise exception 'class course mismatch' using errcode='42501'; end if;
    perform pg_advisory_xact_lock(hashtextextended(actor_id::text||request_key::text||cid::text,0));
    if exists(select 1 from public.publication_history where actor_user_id=actor_id and idempotency_key=request_key and class_id=cid) then
      result=result||jsonb_build_array(jsonb_build_object('classId',cid,'status','already_applied')); continue;
    end if;
    select current_lesson_id into previous_id from public.classes where id=cid for update;
    insert into public.lesson_publications(lesson_id,class_id,status,available_at,published_by,published_at,courseware_version)
      values(target_lesson_id,cid,'published',now(),actor_id,now(),published_version)
      on conflict(lesson_id,class_id) do update set
        status='published',available_at=now(),published_by=actor_id,published_at=now(),
        courseware_version=published_version,updated_at=now();
    update public.classes set current_lesson_id=target_lesson_id,updated_at=now() where id=cid;
    insert into public.publication_history(class_id,lesson_id,previous_lesson_id,action,actor_user_id,idempotency_key)
      values(cid,target_lesson_id,previous_id,'publish',actor_id,request_key);
    result=result||jsonb_build_array(jsonb_build_object('classId',cid,'status','published'));
  end loop;
  insert into public.teaching_actions(action,teacher_user_id,resource_type,resource_id,metadata)
    values('lesson_published',actor_id,'lesson',target_lesson_id,jsonb_build_object('classCount',cardinality(target_class_ids),'requestKey',request_key));
  return result;
end $$;
revoke all on function public.publish_lesson_to_classes(uuid,uuid[],uuid,uuid) from public,anon,authenticated;
grant execute on function public.publish_lesson_to_classes(uuid,uuid[],uuid,uuid) to service_role;

create or replace function public.rollback_class_publication(target_class_id uuid,actor_id uuid,request_key uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare current_id uuid; previous_id uuid;
begin
  if not exists(select 1 from public.class_teacher_assignments where class_id=target_class_id and teacher_user_id=actor_id) then raise exception 'forbidden' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor_id::text||request_key::text||target_class_id::text,0));
  if exists(select 1 from public.publication_history where actor_user_id=actor_id and idempotency_key=request_key and class_id=target_class_id) then
    select lesson_id into previous_id from public.publication_history where actor_user_id=actor_id and idempotency_key=request_key and class_id=target_class_id; return previous_id;
  end if;
  select current_lesson_id into current_id from public.classes where id=target_class_id for update;
  select h.previous_lesson_id into previous_id from public.publication_history h where h.class_id=target_class_id and h.action='publish' and h.lesson_id=current_id order by h.created_at desc limit 1;
  update public.classes set current_lesson_id=previous_id,updated_at=now() where id=target_class_id;
  update public.lesson_publications set status='archived',updated_at=now() where class_id=target_class_id and lesson_id=current_id;
  insert into public.publication_history(class_id,lesson_id,previous_lesson_id,action,actor_user_id,idempotency_key)
    values(target_class_id,previous_id,current_id,'rollback',actor_id,request_key);
  return previous_id;
end $$;
revoke all on function public.rollback_class_publication(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.rollback_class_publication(uuid,uuid,uuid) to service_role;

create index if not exists courseware_lesson_idx on public.courseware(lesson_id);
create index if not exists publication_class_status_idx on public.lesson_publications(class_id,status,published_at desc);
create index if not exists versions_courseware_idx on public.courseware_versions(courseware_id,version desc);

commit;
