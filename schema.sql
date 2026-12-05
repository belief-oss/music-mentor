begin;
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  role text not null default 'student' check (role in ('student','teacher')),
  join_code uuid not null unique default gen_random_uuid()
);
create table public.classes (
  teacher_id uuid references public.profiles on delete cascade,
  student_id uuid references public.profiles on delete cascade,
  primary key(teacher_id,student_id),
  check(teacher_id<>student_id)
);
create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null,
  student_id uuid not null,
  title text not null check (char_length(title) between 1 and 120),
  instructions text not null check (char_length(instructions)<=4000),
  created_at timestamptz not null default now(),
  foreign key(teacher_id,student_id) references public.classes on delete cascade
);
create table public.submissions (
  assignment_id uuid primary key references public.assignments on delete cascade,
  body text not null check(char_length(body) between 1 and 5000)
);
create table public.feedback (
  assignment_id uuid primary key references public.assignments on delete cascade,
  body text not null check(char_length(body) between 1 and 5000)
);
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;
alter table public.feedback enable row level security;
revoke all on public.profiles,public.classes,public.assignments,public.submissions,public.feedback from anon,authenticated;
grant select (id,name,role) on public.profiles to authenticated;
grant select on public.classes,public.assignments,public.submissions,public.feedback to authenticated;
grant insert on public.assignments,public.submissions,public.feedback to authenticated;
create policy class_participant on public.classes for select to authenticated using (auth.uid() in (teacher_id,student_id));
create policy profile_participant on public.profiles for select to authenticated using (
  id=auth.uid() or exists(select 1 from public.classes where profiles.id in (teacher_id,student_id))
);
create policy task_participant on public.assignments for select to authenticated using (auth.uid() in (teacher_id,student_id));
create policy teacher_assign on public.assignments for insert to authenticated with check (
  teacher_id=auth.uid() and exists(select 1 from public.classes c where c.teacher_id=auth.uid() and c.student_id=assignments.student_id)
);
create policy submission_read on public.submissions for select to authenticated using (
  exists(select 1 from public.assignments a where a.id=assignment_id)
);
create policy student_submit on public.submissions for insert to authenticated with check (
  exists(select 1 from public.assignments a where a.id=assignment_id and a.student_id=auth.uid())
);
create policy feedback_read on public.feedback for select to authenticated using (
  exists(select 1 from public.assignments a where a.id=assignment_id)
);
create policy teacher_feedback on public.feedback for insert to authenticated with check (
  exists(select 1 from public.assignments a join public.submissions s on s.assignment_id=a.id
    where a.id=feedback.assignment_id and a.teacher_id=auth.uid())
);
create function public.create_profile(display_name text) returns void language sql security definer set search_path='' as $$
  insert into public.profiles(id,name) values(auth.uid(),trim(display_name)) on conflict(id) do nothing;
$$;
create function public.join_teacher(code uuid) returns void language plpgsql security definer set search_path='' as $$
declare teacher uuid;
begin
  if not exists(select 1 from public.profiles where id=auth.uid() and role='student') then raise exception 'Student account required'; end if;
  select id into teacher from public.profiles where join_code=code and role='teacher';
  if teacher is null then raise exception 'Invalid teacher code'; end if;
  insert into public.classes(teacher_id,student_id) values(teacher,auth.uid()) on conflict do nothing;
end;
$$;
create function public.my_teacher_code() returns uuid language sql security definer set search_path='' as $$ select join_code from public.profiles where id=auth.uid() and role='teacher'; $$;

revoke execute on function public.create_profile(text),public.join_teacher(uuid),public.my_teacher_code() from public,anon;
grant execute on function public.create_profile(text),public.join_teacher(uuid),public.my_teacher_code() to authenticated;
-- 教师须由管理员核实身份，再在 SQL Editor 内将对应 profile 的 role 改为 teacher。
commit;
