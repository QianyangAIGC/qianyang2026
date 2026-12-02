select
  (select count(*) from information_schema.tables
    where table_schema='public' and table_name in (
      'profiles','login_accounts','courses','class_types','classes',
      'class_teacher_assignments','lessons','courseware','slides',
      'slide_elements','lesson_publications','class_access_tokens',
      'teaching_actions','app_sessions','audit_logs','courseware_versions',
      'publication_history'
    )) as business_tables,
  (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname in (
      'profiles','login_accounts','courses','class_types','classes',
      'class_teacher_assignments','lessons','courseware','slides',
      'slide_elements','lesson_publications','class_access_tokens',
      'teaching_actions','app_sessions','audit_logs','courseware_versions',
      'publication_history'
    ) and c.relrowsecurity and c.relforcerowsecurity) as rls_forced_tables,
  (select count(*) from pg_policies where schemaname='public') as policies,
  (select count(*) from pg_constraint c join pg_namespace n on n.oid=c.connamespace
    where n.nspname='public' and c.contype in ('f','u','p')) as key_constraints,
  (select count(*) from pg_indexes where schemaname='public') as indexes,
  (select count(*) from storage.buckets where id='courseware-assets') as asset_buckets;
