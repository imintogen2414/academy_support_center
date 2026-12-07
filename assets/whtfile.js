/* 원천세 홈택스 변환신고 파일 — 국세청 「원천세 이행상황신고서 전산매체 제출요령(2026.5.16)」 그대로
   - LINE SEQUENTIAL: 줄(레코드)마다 CR/LF, 줄마다 정해진 바이트 길이
   - 한글은 2바이트 완성형(KS X 1001 = EUC-KR). 표는 빌드가 만든 /assets/vendor/euckr.js(window.EUCKR, 94×94 순서)
   - 문자 칸은 왼쪽부터 쓰고 남는 자리는 빈칸, 숫자 칸은 앞을 0으로 채움(음수는 '-' + 0 채움)
   - 레코드: 21 Header(400) → 22 환급세액 조정(200) → 23 원천징수 명세 및 납부세액(150, 금액이 있는 소득만 + 가감계 + A99 총합계)
   - 파일 이름: 작성일자(YYYYMMDD) + C103900 + . + 신고구분상세코드(01 정기 · 03 기한 후)
   주민등록번호 같은 개인 정보는 이 신고서에 들어가지 않아요. 화면(app.js whtFileDialog)과 node 시험이 같이 써요. */
(function (root) {
  const FORM = 'C103900';
  // 소득 코드 → 가감계 코드 (학원에서 쓰는 것: 근로 간이세액 A01 · 일용 A03 → A10, 사업 매월징수 A25 → A30)
  const SUB = { A01: 'A10', A02: 'A10', A03: 'A10', A25: 'A30' };
  const ORDER = ['A01', 'A02', 'A03', 'A10', 'A25', 'A30', 'A99'];
  let MAP = null;
  function encMap() {
    if (MAP) return MAP;
    const t = root.EUCKR;
    if (!t || t.length !== 8836) throw new Error('euckr_table');
    MAP = new Map();
    for (let i = 0; i < t.length; i++) { const c = t[i]; if (c !== '\0' && !MAP.has(c)) MAP.set(c, [0xA1 + Math.floor(i / 94), 0xA1 + (i % 94)]); }
    return MAP;
  }
  // 글자 → 바이트 (완성형에 없는 글자는 '?'로 바꾸고 bad에 모아요)
  function encode(s, bad) {
    const m = encMap(), out = [];
    for (const ch of String(s == null ? '' : s)) {
      const cp = ch.codePointAt(0);
      if (cp >= 0x20 && cp < 0x7F) out.push(cp);
      else if (cp < 0x20 || cp === 0x7F) out.push(0x20);
      else { const b = m.get(ch); if (b) out.push(b[0], b[1]); else { if (bad && !bad.includes(ch)) bad.push(ch); out.push(0x3F); } }
    }
    return out;
  }
  // 문자 칸: 왼쪽부터 · 남으면 빈칸 · 넘치면 2바이트 글자를 반으로 자르지 않게 잘라요
  function chr(v, len, bad) {
    const b = encode(v, bad), out = [];
    for (let i = 0; i < b.length;) { const w = b[i] >= 0x80 ? 2 : 1; if (out.length + w > len) break; for (let k = 0; k < w; k++) out.push(b[i + k]); i += w; }
    while (out.length < len) out.push(0x20);
    return out;
  }
  // 숫자 칸: 정수 · 앞을 0으로 (음수는 맨 앞 '-')
  function num(v, len) {
    const n = Math.round(Number(v) || 0), s = String(Math.abs(n));
    if (s.length > (n < 0 ? len - 1 : len)) throw new Error('num_overflow');
    const t = n < 0 ? '-' + s.padStart(len - 1, '0') : s.padStart(len, '0');
    return [...t].map(c => c.charCodeAt(0));
  }
  const ym = s => String(s).replace(/\D/g, '').slice(0, 6);
  const ymd = s => String(s).replace(/\D/g, '').slice(0, 8);
  const nextYm = m => { const [y, mo] = [+m.slice(0, 4), +m.slice(4, 6)]; return mo === 12 ? `${y + 1}01` : `${y}${String(mo + 1).padStart(2, '0')}`; };
  function rec(fields, len) {
    const out = [].concat(...fields);
    if (out.length !== len) throw new Error(`record_len ${out.length}/${len}`);
    return out;
  }
  /* info: { bizno 사업자번호, hometaxId 홈택스 아이디, name 상호, ceo 대표자, addr, tel, email }
     opt: { month 'YYYY-MM' 귀속 · 지급 달, today 'YYYY-MM-DD', late: 기한 후 신고면 true }
     rows: [{ code: 'A01'|'A03'|'A25', cnt 인원, gross 총지급액, tax 소득세 }] (같은 코드는 합쳐요) */
  function build(info, rows, opt) {
    const bad = [], errs = [];
    const bizno = String(info.bizno || '').replace(/\D/g, ''), hid = String(info.hometaxId || '').trim();
    if (bizno.length !== 10) errs.push('사업자등록번호 10자리를 넣어 주세요.');
    if (!hid) errs.push('홈택스 아이디를 넣어 주세요.');
    else if (!/^[\x21-\x7e]{1,20}$/.test(hid)) errs.push('홈택스 아이디는 영문 · 숫자 20자까지예요.');
    if (!String(info.name || '').trim()) errs.push('상호(학원 이름)를 넣어 주세요.');
    if (!String(info.ceo || '').trim()) errs.push('대표자 이름을 넣어 주세요.');
    const by = {};
    for (const r of rows || []) {
      if (!SUB[r.code]) { errs.push(`소득 코드 ${r.code || '(없음)'}는 이 파일로 낼 수 없어요. 원천세 계산에서 강사 구분(프리랜서 · 일용직 · 근로)을 골라 주세요.`); continue; }
      const x = by[r.code] || (by[r.code] = { cnt: 0, gross: 0, tax: 0 });
      x.cnt += Math.round(+r.cnt || 0); x.gross += Math.round(+r.gross || 0); x.tax += Math.round(+r.tax || 0);
    }
    const codes = Object.keys(by);
    if (!codes.length) errs.push('이 달에 신고할 지급이 없어요.');
    for (const c of codes) { const x = by[c]; if (x.cnt < 1 || x.gross <= x.cnt) errs.push(`${c}: 인원은 1명 이상, 총지급액은 인원보다 커야 해요.`); if (x.tax < 0) errs.push(`${c}: 소득세가 음수예요.`); }
    if (errs.length) return { errs };
    const month = ym(opt.month), today = ymd(opt.today), late = !!opt.late;
    const detail = late ? '03' : '01', submit = late ? today.slice(0, 6) : nextYm(month);
    // 가감계 · 총합계 (명세 줄은 납부세액 0, 가감계 줄에 납부세액)
    const subs = {};
    for (const c of codes) { const s = SUB[c], x = by[c], t = subs[s] || (subs[s] = { cnt: 0, gross: 0, tax: 0 }); t.cnt += x.cnt; t.gross += x.gross; t.tax += x.tax; }
    const all = Object.values(subs).reduce((a, x) => ({ cnt: a.cnt + x.cnt, gross: a.gross + x.gross, tax: a.tax + x.tax }), { cnt: 0, gross: 0, tax: 0 });
    const lines23 = [];
    for (const c of ORDER) {
      const isSub = c in subs || c === 'A99', x = c === 'A99' ? all : by[c] || subs[c];
      if (!x) continue;
      lines23.push({ code: c, sub: isSub, ...x, pay: isSub ? x.tax : 0 });
    }
    const L = [];
    // 21 Header (400)
    L.push(rec([
      chr('21', 2), chr(FORM, 7), chr(bizno, 13), chr('14', 2), chr('01', 2), chr(detail, 2), chr('F01', 3),
      chr(month, 6), chr(month, 6), chr(submit, 6), chr(hid, 20), chr('FF001', 5),
      chr('', 10), chr('', 30), chr('', 6), chr('', 14), // 세무대리인 (없음)
      chr(info.name, 30, bad), chr(info.addr || '', 70, bad), chr(info.tel || '', 14, bad), chr(info.email || '', 50, bad), chr(info.ceo, 30, bad),
      chr('01', 2), // 원천신고구분: 매월
      chr('N', 1), chr('N', 1), chr('N', 1), chr('N', 1), chr('N', 1), chr('N', 1), chr('N', 1), chr('N', 1), // 연말정산 · 소득처분 · 환급신청 · 일괄납부 · 사업자단위 · 부표 · 승계 · 기납부
      chr('', 3), chr('', 20), chr(today, 8), chr('9000', 4), chr('', 27)
    ], 400));
    // 22 환급세액 조정 (200) — 환급할 세액이 없는 학원 기준 모두 0
    L.push(rec([chr('22', 2), chr(FORM, 7), ...Array.from({ length: 12 }, () => num(0, 15)), chr('', 11)], 200));
    // 23 원천징수 명세 및 납부세액 (150)
    for (const r of lines23) L.push(rec([chr('23', 2), chr(FORM, 7), chr(r.code, 3), num(r.cnt, 15), num(r.gross, 15), num(r.tax, 15), num(0, 15), num(0, 15), num(0, 15), num(r.pay, 15), num(0, 15), chr('', 18)], 150));
    const bytes = new Uint8Array(L.reduce((a, l) => a + l.length + 2, 0));
    let p = 0; for (const l of L) { bytes.set(l, p); p += l.length; bytes[p++] = 13; bytes[p++] = 10; }
    return { name: `${today}${FORM}.${detail}`, bytes, lines: lines23, total: all, submit, detail, bad };
  }
  /* 간이지급명세서(거주자의 사업소득) — 국세청 전산매체 제출요령(2024년 2월 제출분부터 적용)
     A 제출자(170) → B 지급자 집계(170) → C 소득자(170) × 사람 수. 자료구분 50, 세율 3%, 파일 이름 SF + 사업자번호 앞 7자리 + . + 뒤 3자리.
     info: { bizno, hometaxId, name, office 세무서코드 3자리, who 제출자 구분(2 법인 · 3 개인), dept 담당 부서, staff 담당자, tel 담당자 전화 }
     people: [{ name, rrn 주민번호 13자리, foreign, job 업종코드, gross 지급액 }] — 소득세 = 지급액 3%(10원 미만 버림), 지방소득세 = 소득세 10%(10원 미만 버림)
     opt: { month 'YYYY-MM' 지급 달(귀속 달도 같게), today 'YYYY-MM-DD' } */
  const SIMPLE_JOBS = { '940903': '학원강사', '940925': '방과후강사', '940920': '학습지방문강사', '940921': '교육교구방문강사', '940909': '기타자영업' };
  const cut10 = n => Math.floor(Math.max(0, n) / 10) * 10;
  function buildSimple(info, people, opt) {
    const bad = [], errs = [];
    const bizno = String(info.bizno || '').replace(/\D/g, ''), hid = String(info.hometaxId || '').trim(), office = String(info.office || '').replace(/\D/g, '');
    if (bizno.length !== 10) errs.push('사업자등록번호 10자리를 넣어 주세요.');
    if (!hid) errs.push('홈택스 아이디를 넣어 주세요.');
    else if (!/^[\x21-\x7e]{1,20}$/.test(hid)) errs.push('홈택스 아이디는 영문 · 숫자 20자까지예요.');
    if (office.length !== 3) errs.push('관할 세무서 코드 3자리를 넣어 주세요.');
    if (!String(info.name || '').trim()) errs.push('상호(학원 이름)를 넣어 주세요.');
    for (const [k, t] of [['dept', '담당 부서를'], ['staff', '담당자 이름을'], ['tel', '담당자 전화를']]) if (!String(info[k] || '').trim()) errs.push(`${t} 넣어 주세요.`);
    const list = (people || []).map(p => {
      const gross = Math.round(+p.gross || 0), tax = cut10(gross * 0.03), local = cut10(tax * 0.1);
      return { name: String(p.name || '').replace(/\s+/g, ''), rrn: String(p.rrn || '').replace(/\D/g, ''), foreign: !!p.foreign, job: SIMPLE_JOBS[p.job] ? p.job : '940903', gross, tax, local };
    });
    if (!list.length) errs.push('이 달에 프리랜서(사업소득)로 준 돈이 없어요.');
    for (const p of list) {
      if (!p.name) errs.push('이름이 빈 강사가 있어요.');
      if (p.rrn.length !== 13) errs.push(`${p.name || '강사'}: 주민등록번호 13자리를 넣어 주세요.`);
      if (p.gross <= 0) errs.push(`${p.name}: 지급액이 없어요.`);
    }
    if (errs.length) return { errs };
    const month = String(opt.month).replace(/\D/g, '').slice(0, 6), yy = month.slice(0, 4), mm = month.slice(4, 6), today = String(opt.today).replace(/\D/g, '').slice(0, 8);
    const total = list.reduce((a, p) => a + p.gross, 0);
    const L = [];
    L.push(rec([chr('A', 1), num(50, 2), chr(office, 3), chr(today, 8), num(info.who === '2' ? 2 : 3, 1), chr('', 6), chr(hid, 20), chr('9000', 4), chr(bizno, 10),
      chr(info.name, 30, bad), chr(info.dept, 30, bad), chr(info.staff, 30, bad), chr(info.tel, 15, bad), num(1, 5), chr('', 5)], 170));
    L.push(rec([chr('B', 1), num(50, 2), chr(office, 3), num(1, 6), chr(info.name, 40, bad), chr('', 30), chr(bizno, 10), chr('', 13),
      num(yy, 4), num(+mm <= 6 ? 1 : 2, 1), num(list.length, 10), num(total, 13), num(mm, 2), chr('', 35)], 170));
    list.forEach((p, i) => L.push(rec([chr('C', 1), num(50, 2), chr(office, 3), num(i + 1, 7), chr(bizno, 10), chr(p.job, 6), chr(p.name, 30, bad), chr(p.rrn, 13),
      chr(p.foreign ? '9' : '1', 1), chr('', 2), chr('', 4), chr(yy, 4), chr('', 4), num(p.gross, 13), num(3, 2), num(p.tax, 13), num(p.local, 13), num(mm, 2), chr('', 40)], 170)));
    const bytes = new Uint8Array(L.length * 172);
    let q = 0; for (const l of L) { bytes.set(l, q); q += l.length; bytes[q++] = 13; bytes[q++] = 10; }
    return { name: `SF${bizno.slice(0, 7)}.${bizno.slice(7)}`, bytes, people: list, total, bad };
  }
  /* 일용근로소득 지급명세서 — 국세청 「일용근로소득 지급명세서 전산매체 제출요령(2023.7.1)」 · 오류검증 기준
     A 제출자 · B 지급자 집계 · C 소득자, 모두 240바이트 + CR/LF, 자료구분 28, 파일 이름 I + 사업자번호 앞 7자리 + . + 뒤 3자리.
     people: [{ name, rrn, foreign, phone, days 근무일수, last 최종 근무일, gross 과세소득, tax 소득세, local 지방소득세 }] — 근무월 = 지급월.
     info: 간이지급명세서와 같고 + ceo 대표자, ceoRrn 대표자 주민번호(선택 · 저장 안 함), email */
  function buildDaily(info, people, opt) {
    const bad = [], errs = [];
    const bizno = String(info.bizno || '').replace(/\D/g, ''), hid = String(info.hometaxId || '').trim(), office = String(info.office || '').replace(/\D/g, '');
    if (bizno.length !== 10) errs.push('사업자등록번호 10자리를 넣어 주세요.');
    if (!hid) errs.push('홈택스 아이디를 넣어 주세요.');
    else if (!/^[\x21-\x7e]{1,20}$/.test(hid)) errs.push('홈택스 아이디는 영문 · 숫자 20자까지예요.');
    if (office.length !== 3) errs.push('관할 세무서 코드 3자리를 넣어 주세요.');
    for (const [k, t] of [['name', '상호(학원 이름)를'], ['ceo', '대표자 이름을'], ['dept', '담당 부서를'], ['staff', '담당자 이름을'], ['tel', '담당자 전화를']]) if (!String(info[k] || '').trim()) errs.push(`${t} 넣어 주세요.`);
    const ceoRrn = String(info.ceoRrn || '').replace(/\D/g, '');
    if (ceoRrn && ceoRrn.length !== 13) errs.push('대표자 주민등록번호는 13자리예요 (모르면 비워 두세요).');
    const month = String(opt.month).replace(/\D/g, '').slice(0, 6), yy = month.slice(0, 4), mm = +month.slice(4, 6), today = String(opt.today).replace(/\D/g, '').slice(0, 8);
    const endDay = new Date(+yy, mm, 0).getDate(), q = Math.ceil(mm / 3);
    const list = (people || []).map(p => {
      let tax = Math.max(0, Math.round(+p.tax || 0)), local = Math.max(0, Math.round(+p.local || 0));
      if (tax < 1000) { tax = 0; local = 0; } // 소득세가 1,000원 미만이면 0 (소액부징수)
      return { name: String(p.name || '').replace(/\s+/g, ''), rrn: String(p.rrn || '').replace(/\D/g, ''), foreign: !!p.foreign, phone: String(p.phone || '').trim(), days: Math.round(+p.days || 0), last: Math.round(+p.last || 0), gross: Math.round(+p.gross || 0), tax, local };
    });
    if (!list.length) errs.push('이 달에 일용직으로 준 돈이 없어요.');
    for (const p of list) {
      const who = p.name || '강사';
      if (!p.name) errs.push('이름이 빈 강사가 있어요.');
      if (p.rrn.length !== 13) errs.push(`${who}: 주민등록번호 13자리를 넣어 주세요.`);
      if (p.gross <= 0) errs.push(`${who}: 지급액이 없어요.`);
      if (p.days < 1 || p.days > endDay) errs.push(`${who}: 근무일수는 1 ~ ${endDay}일이에요.`);
      if (p.last < 1 || p.last > endDay) errs.push(`${who}: 마지막 근무일(1 ~ ${endDay}일)을 넣어 주세요.`);
      else if (p.last < p.days) errs.push(`${who}: 마지막 근무일은 근무일수보다 작을 수 없어요.`);
      if (p.days <= 1 && p.gross >= 1000000) errs.push(`${who}: 하루 근무에 100만 원 이상이면 국세청이 오류로 봐요. 근무일수를 확인해 주세요.`);
      if (p.tax > Math.max(0, (p.gross - 100000) * 0.027)) errs.push(`${who}: 소득세가 국세청 기준보다 커요. 원천세 계산에서 근무일수 · 지급액을 확인해 주세요.`);
    }
    if (errs.length) return { errs };
    const sum = k => list.reduce((a, p) => a + p[k], 0), uniq = new Set(list.map(p => p.rrn)).size;
    const L = [];
    L.push(rec([chr('A', 1), num(28, 2), chr(office, 3), chr(today, 8), num(info.who === '2' ? 2 : 3, 1), chr('', 6), chr(hid, 20), chr('9000', 4), chr(bizno, 10),
      chr(info.name, 40, bad), chr(info.dept, 30, bad), chr(info.staff, 30, bad), chr(info.tel, 15, bad), num(1, 5), num(q, 1), num(mm, 2), chr('', 62)], 240));
    L.push(rec([chr('B', 1), num(28, 2), chr(office, 3), num(1, 6), chr(bizno, 10), chr(info.name, 40, bad), chr(info.ceo, 30, bad), chr(ceoRrn, 13), chr(info.bizTel || info.tel, 15, bad), chr(info.email || '', 40, bad),
      chr(yy, 4), chr(String(q), 1), num(uniq, 6), num(list.length, 6), num(sum('gross'), 15), num(0, 15), num(sum('tax'), 15), num(sum('local'), 15), num(mm, 2), chr('', 1)], 240));
    list.forEach((p, i) => L.push(rec([chr('C', 1), num(28, 2), chr(office, 3), num(i + 1, 6), chr(bizno, 10), chr(p.rrn, 13), chr(p.name, 30, bad), num(p.foreign ? 9 : 1, 1), chr(p.phone, 15, bad),
      num(mm, 2), num(mm, 2), num(p.days, 2), num(p.gross, 13), num(0, 13), num(p.tax, 13), num(p.local, 13), num(p.last, 2), chr('', 99)], 240)));
    const bytes = new Uint8Array(L.length * 242);
    let o = 0; for (const l of L) { bytes.set(l, o); o += l.length; bytes[o++] = 13; bytes[o++] = 10; }
    return { name: `I${bizno.slice(0, 7)}.${bizno.slice(7)}`, bytes, people: list, total: sum('gross'), tax: sum('tax'), bad };
  }
  root.WHT_FILE = { build, buildSimple, buildDaily, encode, SUB, SIMPLE_JOBS };
})(typeof window !== 'undefined' ? window : globalThis);
