select
  (select count(*) from auth.users where raw_user_meta_data->>'local_acceptance_seed'='true') as auth_users,
  (select count(*) from public.profiles p join public.login_accounts a on a.auth_user_id=p.auth_user_id where a.username_normalized like 'uat_%') as synchronized_accounts,
  (select count(*) from public.courses where title in ('AIGC教学测试课程','讲师B隔离校验课程')) as courses,
  (select count(*) from public.classes where name in ('UAT基础班','UAT进阶班')) as classes,
  (select count(*) from public.lessons where title in ('第一课：认识生成式AI','第二课：提示词实践')) as lessons,
  (select count(*) from public.courseware where title in ('AIGC 本地验收课件','第二课：提示词实践课件')) as courseware,
  (select count(*) from public.slides s join public.courseware c on c.id=s.courseware_id where c.title in ('AIGC 本地验收课件','第二课：提示词实践课件')) as slides,
  (select count(*) from public.slide_elements e join public.slides s on s.id=e.slide_id join public.courseware c on c.id=s.courseware_id where c.title in ('AIGC 本地验收课件','第二课：提示词实践课件')) as slide_elements,
  (select count(*) from public.class_access_tokens t join public.classes c on c.id=t.class_id where c.name in ('UAT基础班','UAT进阶班') and t.disabled_at is null) as active_tokens,
  (select count(*) from public.class_teacher_assignments a join public.classes c on c.id=a.class_id where c.name in ('UAT基础班','UAT进阶班')) as assignments;
