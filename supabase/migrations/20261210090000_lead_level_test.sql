-- 상담 · 등록에 레벨테스트 단계 + 점수 칸
--   단계: 문의 → 상담 → 레벨테스트(test) → 체험수업 → 등록
--   결과: 본 날(test_day) · 과목별 점수(test_scores = [{s: 과목, v: 점수, m: 만점}], 10개까지) · 레벨/추천 반(test_level) · 메모(test_note)
--   등록한 뒤에도 leads에 그대로 남아요(학생 한 명 보기 상담 기록은 lead_notes "레벨테스트" 줄로 이어져요).
alter table public.leads drop constraint if exists leads_stage_check;
alter table public.leads add constraint leads_stage_check check (stage in ('inquiry', 'consult', 'test', 'trial', 'enrolled'));

alter table public.leads
  add column if not exists test_day date,
  add column if not exists test_scores jsonb not null default '[]'::jsonb
    check (jsonb_typeof(test_scores) = 'array' and jsonb_array_length(test_scores) <= 10),
  add column if not exists test_level text check (char_length(test_level) <= 30),
  add column if not exists test_note text check (char_length(test_note) <= 500);

grant insert (test_day, test_scores, test_level, test_note) on public.leads to authenticated;
grant update (test_day, test_scores, test_level, test_note) on public.leads to authenticated;

comment on table public.leads is '상담·등록 (문의 → 상담 → 레벨테스트 → 체험수업 → 등록)';
