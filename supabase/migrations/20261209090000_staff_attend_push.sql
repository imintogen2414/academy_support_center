-- 학생 출석을 담당 선생님에게도 (학부모님께 가는 출석 알림처럼)
--   학생이 학원 입구에서 QR · 출석 번호로 직접 출석하면(method qr · kiosk), 그 학생을 맡은 강사에게 휴대폰 알림(kind attend).
--   맡은 강사 = 원장이 정한 담당 반(academy_members.classes) · 시간표에서 그 반 담당 강사 · 그 학생을 직접 추가한 강사.
--   선생님이 직접 넣은 출결은 넣은 사람이 이미 알아서 보내지 않아요. 학부모 알림은 예전 그대로.
create or replace function private.push_attend() returns trigger language plpgsql security definer set search_path = ''
as $$
declare tgt uuid[]; staff uuid[]; s record; t text; st text;
begin
  if new.status is null or (tg_op = 'UPDATE' and old.status is not distinct from new.status) then return null; end if;
  if new.day <> (now() at time zone 'Asia/Seoul')::date then return null; end if; -- 지난 날짜 고치기는 알리지 않아요
  select id, name, class_name, added_by into s from public.students where id = new.student_id;
  t := to_char(coalesce(new.checked_at, now()) at time zone 'Asia/Seoul', 'HH24:MI');
  st := case new.status when 'present' then '출석' when 'late' then '지각' when 'absent' then '결석' when 'early' then '조퇴' else new.status end;
  -- 학부모
  select array_agg(l.user_id) into tgt from public.student_links l join public.academy_members m on m.academy_id = l.academy_id and m.user_id = l.user_id and m.role = 'parent'
    where l.student_id = new.student_id;
  perform private.push(tgt, 'attend', coalesce(s.name, '아이') || ' ' || st,
    t || case new.method when 'qr' then ' · QR로 출석했어요' when 'kiosk' then ' · 출석 번호로 출석했어요' else ' · 선생님이 넣었어요' end,
    '/app#kid/attend', 'attend-' || new.student_id);
  -- 담당 강사 (학생이 직접 출석했을 때만)
  if new.method in ('qr', 'kiosk') then
    select array_agg(distinct m.user_id) into staff
    from public.academy_members m left join public.profiles p on p.id = m.user_id
    where m.academy_id = new.academy_id and m.role = 'teacher'
      and (m.user_id = s.added_by
        or (s.class_name is not null and (s.class_name = any (m.classes)
          or exists (select 1 from public.timetable tt where tt.academy_id = m.academy_id and tt.class_name = s.class_name
                       and tt.teacher_name is not null and tt.teacher_name = coalesce(p.name, p.username)))));
    perform private.push(staff, 'attend', coalesce(s.name, '학생') || ' ' || st || coalesce(' · ' || s.class_name, ''),
      t || case new.method when 'qr' then ' · QR로 직접 출석했어요' else ' · 출석 번호로 직접 출석했어요' end,
      '/app#admin/attend', 'satt-' || new.student_id);
  end if;
  return null;
end $$;
revoke execute on function private.push_attend() from public, anon, authenticated;
