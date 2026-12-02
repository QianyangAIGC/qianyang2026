begin;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values(
  'courseware-assets',
  'courseware-assets',
  true,
  10485760,
  array['image/jpeg','image/png','image/webp','image/gif']
)
on conflict(id) do update set
  public=excluded.public,
  file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

-- Uploads and deletes are server-only through the service role after application
-- ownership checks. The public bucket is read-only for presentation/student pages.

create or replace function public.create_lesson_with_courseware(
  target_course_id uuid, lesson_title text, document jsonb, actor_id uuid
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  new_lesson_id uuid;
  new_courseware_id uuid;
  next_order integer;
  slide jsonb;
  element jsonb;
  slide_id uuid;
  element_id uuid;
begin
  if not exists(
    select 1 from public.courses
    where id=target_course_id and owner_teacher_id=actor_id and status='active'
  ) then raise exception 'forbidden course' using errcode='42501'; end if;
  if char_length(trim(lesson_title)) not between 1 and 200 then
    raise exception 'invalid title' using errcode='22023';
  end if;
  if jsonb_typeof(document->'slides')<>'array' or jsonb_array_length(document->'slides')<1 then
    raise exception 'invalid document' using errcode='22023';
  end if;
  select coalesce(max(sort_order),-1)+1 into next_order
    from public.lessons where course_id=target_course_id;
  insert into public.lessons(course_id,owner_teacher_id,title,sort_order)
    values(target_course_id,actor_id,trim(lesson_title),next_order)
    returning id into new_lesson_id;
  insert into public.courseware(course_id,lesson_id,owner_teacher_id,title,current_version,theme_json)
    values(target_course_id,new_lesson_id,actor_id,trim(lesson_title),1,coalesce(document->'theme','{}'::jsonb))
    returning id into new_courseware_id;
  for slide in select value from jsonb_array_elements(document->'slides') loop
    slide_id=coalesce(nullif(slide->>'id','')::uuid,gen_random_uuid());
    insert into public.slides(id,courseware_id,sort_order,background_json,notes)
      values(slide_id,new_courseware_id,coalesce((slide->>'sortOrder')::integer,0),coalesce(slide->'background','{}'::jsonb),left(slide->>'notes',5000));
    if jsonb_typeof(slide->'elements')='array' then
      for element in select value from jsonb_array_elements(slide->'elements') loop
        element_id=coalesce(nullif(element->>'id','')::uuid,gen_random_uuid());
        insert into public.slide_elements(id,slide_id,type,content_json,style_json,position_json,z_index)
          values(element_id,slide_id,left(element->>'type',40),coalesce(element->'content','{}'::jsonb),coalesce(element->'style','{}'::jsonb),coalesce(element->'position','{}'::jsonb),coalesce((element->>'zIndex')::integer,0));
      end loop;
    end if;
  end loop;
  insert into public.courseware_versions(courseware_id,version,snapshot_json,created_by)
    values(new_courseware_id,1,document,actor_id);
  return jsonb_build_object(
    'id',new_lesson_id,
    'title',trim(lesson_title),
    'course_id',target_course_id,
    'coursewareId',new_courseware_id
  );
end $$;
revoke all on function public.create_lesson_with_courseware(uuid,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.create_lesson_with_courseware(uuid,text,jsonb,uuid) to service_role;

commit;
