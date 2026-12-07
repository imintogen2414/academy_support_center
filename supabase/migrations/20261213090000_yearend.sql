-- 근로소득 연말정산 입력 (세금 · 신고 → 근로 연말정산 탭)
--   강사(원천세 계산의 이름) · 귀속 연도마다 한 줄: 공제 입력(data) + 계산 결과 요약(result)
--   주민등록번호는 넣지 않아요 — 계산은 생년월일로, 홈택스 제출 파일을 받을 때만 창에서 넣어요.
--   원장 · "원천세" 권한 강사만(private.can_do(학원, 'payroll')), 되돌리기 기록(zz_change_log)도 남아요.
create table if not exists public.yearend_inputs (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies (id) on delete cascade,
  year smallint not null check (year between 2020 and 2100),
  person_name text not null check (char_length(trim(person_name)) between 1 and 50),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 200000),
  result jsonb not null default '{}'::jsonb check (jsonb_typeof(result) = 'object'),
  updated_by_name text,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (academy_id, year, person_name)
);
alter table public.yearend_inputs enable row level security;
create policy "연말정산 보기" on public.yearend_inputs for select to authenticated using (private.can_do(academy_id, 'payroll'));
create policy "연말정산 넣기" on public.yearend_inputs for insert to authenticated with check (private.can_do(academy_id, 'payroll'));
create policy "연말정산 고치기" on public.yearend_inputs for update to authenticated using (private.can_do(academy_id, 'payroll')) with check (private.can_do(academy_id, 'payroll'));
create policy "연말정산 지우기" on public.yearend_inputs for delete to authenticated using (private.can_do(academy_id, 'payroll'));
revoke all on public.yearend_inputs from anon, authenticated;
grant select, delete on public.yearend_inputs to authenticated;
grant insert (academy_id, year, person_name, data, result) on public.yearend_inputs to authenticated;
grant update (data, result) on public.yearend_inputs to authenticated;

-- 고친 사람 · 시각
create or replace function private.yearend_stamp() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by_name := coalesce((select p.name from public.profiles p where p.id = auth.uid()), new.updated_by_name);
  return new;
end $$;
drop trigger if exists yearend_stamp on public.yearend_inputs;
create trigger yearend_stamp before insert or update on public.yearend_inputs for each row execute function private.yearend_stamp();
drop trigger if exists zz_change_log on public.yearend_inputs;
create trigger zz_change_log after insert or update or delete on public.yearend_inputs for each row execute function private.log_change();

comment on table public.yearend_inputs is '근로소득 연말정산 입력 · 결과 (강사 · 귀속 연도마다, 주민번호 없음)';
