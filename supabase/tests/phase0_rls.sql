-- Run with `supabase test db` against a disposable local Supabase instance.
begin;
create extension if not exists pgtap;
select plan(11);
select has_table('public','profiles','profiles exists');
select has_table('public','class_teacher_assignments','assistant assignments exist');
select is((select relrowsecurity from pg_class where oid='public.profiles'::regclass),true,'profiles RLS enabled');
select is((select relrowsecurity from pg_class where oid='public.classes'::regclass),true,'classes RLS enabled');
select is((select relrowsecurity from pg_class where oid='public.courseware'::regclass),true,'courseware RLS enabled');
select is((select relrowsecurity from pg_class where oid='public.class_access_tokens'::regclass),true,'tokens RLS enabled');
select is(
  (select count(*)::integer from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where n.nspname='public' and c.relname=any(array[
    'profiles','login_accounts','courses','class_types','classes','class_teacher_assignments','lessons',
    'courseware','slides','slide_elements','lesson_publications','class_access_tokens','teaching_actions','app_sessions','audit_logs'
   ]) and c.relrowsecurity),
  15,
  'all Phase 0 tables have RLS enabled'
);
select is((select count(*)::integer from pg_policies where schemaname='public' and tablename='login_accounts'),0,'username mapping has no browser policy');
select is((select count(*)::integer from pg_policies where schemaname='public' and tablename='app_sessions'),0,'sessions have no browser policy');
select is((select count(*)::integer from pg_policies where schemaname='public' and tablename='audit_logs'),0,'audit logs have no browser policy');
select ok(
  exists(select 1 from pg_policies where schemaname='public' and tablename='lesson_publications' and qual like '%owner_teacher_id%'),
  'publication policy checks lesson owner as well as class access'
);
select * from finish();
rollback;
