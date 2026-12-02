begin;

create extension if not exists pgcrypto;

do $$ begin
  create type public.app_role as enum ('admin', 'teacher');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.account_status as enum ('active', 'disabled');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.class_staff_role as enum ('lead_teacher', 'assistant');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.publication_status as enum ('draft', 'published', 'scheduled', 'archived');
exception when duplicate_object then null; end $$;

create or replace function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create table if not exists public.profiles (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 100),
  role public.app_role not null default 'teacher',
  status public.account_status not null default 'active',
  must_change_password boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.login_accounts (
  auth_user_id uuid primary key references public.profiles(auth_user_id) on delete cascade,
  username text not null,
  username_normalized text not null unique,
  internal_email text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (username_normalized = lower(trim(username_normalized)))
);

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  owner_teacher_id uuid not null references public.profiles(auth_user_id),
  title text not null,
  status text not null default 'active' check (status in ('active','archived')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.class_types (
  id uuid primary key default gen_random_uuid(), course_id uuid not null references public.courses(id) on delete cascade,
  owner_teacher_id uuid not null references public.profiles(auth_user_id), name text not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(), class_type_id uuid references public.class_types(id) on delete set null,
  teacher_user_id uuid references public.profiles(auth_user_id), name text not null,
  current_lesson_id uuid, status text not null default 'active' check (status in ('active','archived')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.class_teacher_assignments (
  class_id uuid not null references public.classes(id) on delete cascade,
  teacher_user_id uuid not null references public.profiles(auth_user_id) on delete cascade,
  staff_role public.class_staff_role not null, assigned_by uuid references public.profiles(auth_user_id),
  created_at timestamptz not null default now(), primary key (class_id, teacher_user_id)
);
create unique index if not exists one_lead_teacher_per_class on public.class_teacher_assignments(class_id) where staff_role='lead_teacher';

create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(), course_id uuid not null references public.courses(id) on delete cascade,
  owner_teacher_id uuid not null references public.profiles(auth_user_id), title text not null, sort_order integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.classes drop constraint if exists classes_current_lesson_id_fkey;
alter table public.classes add constraint classes_current_lesson_id_fkey foreign key (current_lesson_id) references public.lessons(id) on delete set null;
create table if not exists public.courseware (
  id uuid primary key default gen_random_uuid(), course_id uuid references public.courses(id) on delete cascade,
  owner_teacher_id uuid not null references public.profiles(auth_user_id), title text not null,
  theme_json jsonb not null default '{}'::jsonb, status text not null default 'draft', current_version integer not null default 1,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.slides (
  id uuid primary key default gen_random_uuid(), courseware_id uuid not null references public.courseware(id) on delete cascade,
  sort_order integer not null, background_json jsonb not null default '{}'::jsonb, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(courseware_id, sort_order)
);
create table if not exists public.slide_elements (
  id uuid primary key default gen_random_uuid(), slide_id uuid not null references public.slides(id) on delete cascade,
  type text not null, content_json jsonb not null default '{}'::jsonb, style_json jsonb not null default '{}'::jsonb,
  position_json jsonb not null default '{}'::jsonb, z_index integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.lesson_publications (
  id uuid primary key default gen_random_uuid(), lesson_id uuid not null references public.lessons(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade, status public.publication_status not null default 'draft',
  available_at timestamptz, published_by uuid references public.profiles(auth_user_id), published_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(lesson_id,class_id)
);
create table if not exists public.class_access_tokens (
  id uuid primary key default gen_random_uuid(), class_id uuid not null references public.classes(id) on delete cascade,
  token_hash text not null unique, token_suffix text not null, created_by uuid not null references public.profiles(auth_user_id),
  expires_at timestamptz, disabled_at timestamptz, last_used_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.teaching_actions (
  id bigint generated always as identity primary key, action text not null, teacher_user_id uuid references public.profiles(auth_user_id),
  class_id uuid references public.classes(id), resource_type text, resource_id uuid, metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.app_sessions (
  id uuid primary key default gen_random_uuid(), session_hash text not null unique,
  auth_user_id uuid not null references public.profiles(auth_user_id) on delete cascade,
  expires_at timestamptz not null, absolute_expires_at timestamptz not null, revoked_at timestamptz,
  last_seen_at timestamptz not null default now(), created_at timestamptz not null default now()
);
create table if not exists public.audit_logs (
  id bigint generated always as identity primary key, actor_user_id uuid references public.profiles(auth_user_id),
  action text not null, target_type text, target_id text, outcome text not null check (outcome in ('success','failure')),
  request_id uuid not null default gen_random_uuid(), ip_hash text, metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.profiles p where p.auth_user_id=auth.uid() and p.role='admin' and p.status='active');
$$;
create or replace function public.can_access_class(target_class_id uuid) returns boolean language sql stable security definer set search_path=public as $$
  select public.is_admin() or exists(select 1 from public.class_teacher_assignments a where a.class_id=target_class_id and a.teacher_user_id=auth.uid());
$$;
revoke all on function public.is_admin() from public;
revoke all on function public.can_access_class(uuid) from public;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.can_access_class(uuid) to authenticated;

do $$ declare t text; begin
  foreach t in array array['profiles','login_accounts','courses','class_types','classes','class_teacher_assignments','lessons','courseware','slides','slide_elements','lesson_publications','class_access_tokens','teaching_actions','app_sessions','audit_logs'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('alter table public.%I force row level security',t);
  end loop;
end $$;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (auth_user_id=auth.uid() or public.is_admin());
drop policy if exists admin_profiles_write on public.profiles;
create policy admin_profiles_write on public.profiles for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists admin_login_accounts on public.login_accounts;
-- login_accounts contains the server-only username-to-internal-email mapping.
-- It intentionally has no authenticated policy, including for admins.
drop policy if exists courses_owner on public.courses;
create policy courses_owner on public.courses for all to authenticated using (public.is_admin() or owner_teacher_id=auth.uid()) with check (public.is_admin() or owner_teacher_id=auth.uid());
drop policy if exists class_types_owner on public.class_types;
create policy class_types_owner on public.class_types for all to authenticated using (public.is_admin() or owner_teacher_id=auth.uid()) with check (public.is_admin() or owner_teacher_id=auth.uid());
drop policy if exists classes_staff_read on public.classes;
create policy classes_staff_read on public.classes for select to authenticated using (public.can_access_class(id));
drop policy if exists admin_classes_write on public.classes;
create policy admin_classes_write on public.classes for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists assignments_read on public.class_teacher_assignments;
create policy assignments_read on public.class_teacher_assignments for select to authenticated using (public.is_admin() or teacher_user_id=auth.uid());
drop policy if exists admin_assignments_write on public.class_teacher_assignments;
create policy admin_assignments_write on public.class_teacher_assignments for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists lessons_owner on public.lessons;
create policy lessons_owner on public.lessons for all to authenticated using (public.is_admin() or owner_teacher_id=auth.uid()) with check (public.is_admin() or owner_teacher_id=auth.uid());
drop policy if exists courseware_owner on public.courseware;
create policy courseware_owner on public.courseware for all to authenticated using (public.is_admin() or owner_teacher_id=auth.uid()) with check (public.is_admin() or owner_teacher_id=auth.uid());
drop policy if exists slides_owner on public.slides;
create policy slides_owner on public.slides for all to authenticated using (public.is_admin() or exists(select 1 from public.courseware c where c.id=courseware_id and c.owner_teacher_id=auth.uid())) with check (public.is_admin() or exists(select 1 from public.courseware c where c.id=courseware_id and c.owner_teacher_id=auth.uid()));
drop policy if exists elements_owner on public.slide_elements;
create policy elements_owner on public.slide_elements for all to authenticated using (public.is_admin() or exists(select 1 from public.slides s join public.courseware c on c.id=s.courseware_id where s.id=slide_id and c.owner_teacher_id=auth.uid())) with check (public.is_admin() or exists(select 1 from public.slides s join public.courseware c on c.id=s.courseware_id where s.id=slide_id and c.owner_teacher_id=auth.uid()));
drop policy if exists publications_staff on public.lesson_publications;
create policy publications_staff on public.lesson_publications for all to authenticated
using (
  public.can_access_class(class_id)
  and (public.is_admin() or exists(select 1 from public.lessons l where l.id=lesson_id and l.owner_teacher_id=auth.uid()))
)
with check (
  public.can_access_class(class_id)
  and (public.is_admin() or exists(select 1 from public.lessons l where l.id=lesson_id and l.owner_teacher_id=auth.uid()))
);
drop policy if exists class_tokens_staff on public.class_access_tokens;
create policy class_tokens_staff on public.class_access_tokens for all to authenticated using (public.can_access_class(class_id)) with check (public.can_access_class(class_id) and created_by=auth.uid());
drop policy if exists actions_actor on public.teaching_actions;
create policy actions_actor on public.teaching_actions for select to authenticated using (public.is_admin() or teacher_user_id=auth.uid());
drop policy if exists actions_insert on public.teaching_actions;
create policy actions_insert on public.teaching_actions for insert to authenticated with check (teacher_user_id=auth.uid());

-- login_accounts, app_sessions and audit_logs intentionally have no authenticated policies; server-only service role accesses them.
create index if not exists classes_teacher_idx on public.classes(teacher_user_id);
create index if not exists assignments_teacher_idx on public.class_teacher_assignments(teacher_user_id,class_id);
create index if not exists sessions_user_idx on public.app_sessions(auth_user_id,expires_at) where revoked_at is null;
create index if not exists audit_actor_created_idx on public.audit_logs(actor_user_id,created_at desc);

commit;
