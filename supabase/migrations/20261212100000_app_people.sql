-- 바깥 학습 앱(인투 스피킹 랩 등) 학생 ↔ 우리 원생 잇기
--   앱이 연결 키로 기록을 보낼 때 앱 쪽 학생 번호(ext_user) · 이름을 같이 보내요.
--   ① 이미 이어 둔 학생이면 그 원생으로 ② 아니면 이름이 딱 한 명 맞을 때 저절로 잇고 기억
--   ③ 못 찾으면 기록은 app_inbox에 기다리게 두고, 원장 · 강사가 "학습 기록 · 성적표"에서 한 번 골라 주면
--      그 학생의 기다리던 기록이 모두 성적표로 옮겨가고 다음부터는 저절로 들어가요.
create table if not exists public.app_people (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies (id) on delete cascade,
  app text not null check (char_length(app) <= 40),
  ext_user text not null check (char_length(ext_user) <= 80),
  ext_name text check (char_length(ext_name) <= 60),
  ext_class text check (char_length(ext_class) <= 60),
  student_id uuid references public.students (id) on delete set null,
  skip boolean not null default false,          -- "우리 원생 아님"
  waiting integer not null default 0,           -- 기다리는 기록 수
  last_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (academy_id, app, ext_user)
);
create table if not exists public.app_inbox (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies (id) on delete cascade,
  person_id uuid not null references public.app_people (id) on delete cascade,
  rec jsonb not null,                           -- app_records에 넣을 칸 그대로 (student_id만 빠짐)
  created_at timestamptz not null default now()
);
create index if not exists app_inbox_person on public.app_inbox (person_id);
alter table public.app_people enable row level security;
alter table public.app_inbox enable row level security;
create policy "앱 학생 보기" on public.app_people for select to authenticated
  using (private.academy_role(academy_id) in ('owner', 'teacher'));
revoke all on public.app_people from anon, authenticated;
revoke all on public.app_inbox from anon, authenticated;
grant select on public.app_people to authenticated;

-- 이어 주기 · 풀기 · 우리 원생 아님 (원장 · 강사, 강사는 볼 수 있는 학생으로만)
create or replace function public.match_app_person(p_person uuid, p_student uuid, p_skip boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.app_people; n int := 0;
begin
  select * into p from public.app_people where id = p_person;
  if p.id is null or coalesce(private.academy_role(p.academy_id), '') not in ('owner', 'teacher') then raise exception 'not_allowed'; end if;
  if p_student is not null and not exists (select 1 from public.students s where s.id = p_student and s.academy_id = p.academy_id and private.can_see_student(s.id)) then
    raise exception 'not_allowed';
  end if;
  update public.app_people set student_id = p_student, skip = coalesce(p_skip, false) and p_student is null where id = p.id;
  if p_student is not null then
    insert into public.app_records (academy_id, student_id, app, kind, title, subject, score, max_score, level, minutes, detail, happened_at, ext_id)
    select p.academy_id, p_student, coalesce(r->>'app', p.app), coalesce(r->>'kind', 'etc'), r->>'title', r->>'subject',
      (r->>'score')::numeric, (r->>'max_score')::numeric, r->>'level', (r->>'minutes')::int, r->'detail',
      coalesce((r->>'happened_at')::timestamptz, i.created_at), r->>'ext_id'
    from public.app_inbox i, lateral (select i.rec r) x
    where i.person_id = p.id
    on conflict (academy_id, app, ext_id) where ext_id is not null do nothing;
    get diagnostics n = row_count;
    delete from public.app_inbox where person_id = p.id;
    update public.app_people set waiting = 0 where id = p.id;
  end if;
  return jsonb_build_object('ok', true, 'moved', n);
end $$;
revoke execute on function public.match_app_person(uuid, uuid, boolean) from public, anon;
grant execute on function public.match_app_person(uuid, uuid, boolean) to authenticated;

comment on table public.app_people is '바깥 학습 앱 학생 ↔ 우리 원생 (한 번 이어 두면 기록이 저절로 그 원생 성적표로)';
comment on table public.app_inbox is '아직 원생과 안 이어진 앱 학생의 기록 (이어 주면 app_records로 옮겨요)';
