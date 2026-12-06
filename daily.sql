begin;
create table if not exists public.practice_diary (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 practice_date date not null,
 repertoire text not null check(char_length(repertoire) between 1 and 200),
 minutes integer not null check(minutes between 1 and 1440),
 notes text not null default '' check(char_length(notes)<=4000),
 created_at timestamptz not null default now()
);
create table if not exists public.training_records (
 id uuid primary key,
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 question_id text not null check(char_length(question_id) between 1 and 80),
 kind text not null check(char_length(kind) between 1 and 40),
 mode text not null check(mode in ('practice','exam','sight')),
 answer jsonb,
 correct boolean,
 score numeric,
 max_score numeric,
 seconds integer not null check(seconds between 0 and 86400),
 self_rating text check(self_rating in ('还需练习','基本完成','比较熟练')),
 completed_at timestamptz not null,
 created_at timestamptz not null default now(),
 check ((mode='sight' and correct is null and score is null and max_score is null) or (mode<>'sight' and score>=0 and max_score>0 and score<=max_score and correct is not null))
);
create index if not exists diary_user_date on public.practice_diary(user_id,practice_date desc);
create index if not exists training_user_date on public.training_records(user_id,completed_at desc);
alter table public.practice_diary enable row level security;
alter table public.training_records enable row level security;
revoke all on public.practice_diary,public.training_records from anon,authenticated;
grant select,insert,update on public.practice_diary to authenticated;
grant select,insert on public.training_records to authenticated;
drop policy if exists diary_read on public.practice_diary;
create policy diary_read on public.practice_diary for select to authenticated using(user_id=auth.uid() or exists(select 1 from public.classes c where c.teacher_id=auth.uid() and c.student_id=user_id));
drop policy if exists diary_insert on public.practice_diary;
create policy diary_insert on public.practice_diary for insert to authenticated with check(user_id=auth.uid());
drop policy if exists diary_update on public.practice_diary;
create policy diary_update on public.practice_diary for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
drop policy if exists training_read on public.training_records;
create policy training_read on public.training_records for select to authenticated using(user_id=auth.uid() or exists(select 1 from public.classes c where c.teacher_id=auth.uid() and c.student_id=user_id));
drop policy if exists training_insert on public.training_records;
create policy training_insert on public.training_records for insert to authenticated with check(user_id=auth.uid());
commit;
