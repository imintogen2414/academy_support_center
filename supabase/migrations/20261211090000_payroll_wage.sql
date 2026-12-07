-- 근로계약 강사 급여: 간이세액표 원천징수 + 4대보험 근로자 부담 (원천세 계산 "근로소득" 구분)
--   nontax 비과세(식대 등) · family 공제대상가족 수(본인 포함) · kids 8~20세 자녀 수 · tax_pct 원천징수 비율(80 · 100 · 120)
--   ins 4대보험 근로자 부담 {np 국민연금, hi 건강, ltc 장기요양, ei 고용} — 실지급액 = 지급액 − 소득세 − 지방소득세 − 4대보험
alter table public.payroll
  add column if not exists nontax bigint not null default 0 check (nontax >= 0),
  add column if not exists family smallint not null default 1 check (family between 1 and 20),
  add column if not exists kids smallint not null default 0 check (kids between 0 and 20),
  add column if not exists tax_pct smallint not null default 100 check (tax_pct in (80, 100, 120)),
  add column if not exists ins jsonb not null default '{}'::jsonb check (jsonb_typeof(ins) = 'object');
