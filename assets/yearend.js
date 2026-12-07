/* 근로소득 연말정산 + 지급명세서 제출 파일 — 국세청 「2026년 귀속 근로소득(의료비 포함) 전산매체 제출요령(2026.11.13)」 + 정오표(26.11.30)
   - 계산 규칙은 제출요령의 칸마다 적힌 계산식 · 오류 기준을 그대로 옮겼어요(칸 번호를 주석에 [C77]처럼 남겨 둠).
   - 파일: 근로소득 지급명세서(A · B · C · D · E · F · G · H · I · K 레코드, 모두 2,010바이트 + CR/LF)와
           의료비 지급명세서(A 레코드 237바이트 + CR/LF) 두 개. 한글은 EUC-KR(KS X 1001) 2바이트 — WHT_FILE.encode를 같이 써요.
   - 칸 위치는 제출요령 표에서 뽑아 누적 길이로 검증한 LAYOUT(레코드별 "번호:형식길이")을 따라요.
   - 주민등록번호는 저장하지 않아요. 계산은 생년월일로 하고, 파일을 받을 때만 창에서 넣어요(opt.rrn).
   화면(app.js 연말정산 탭)과 node 시험이 같이 써요. */
(function (root) {
  const Y0 = 2026;
  const M = 10000; // 만원
  const fl = n => Math.floor(Math.max(0, +n || 0));
  const n0 = v => Math.max(0, Math.round(+v || 0));
  const min = Math.min, max = Math.max;
  const sum = (a, f) => (a || []).reduce((s, x) => s + (f ? f(x) : x), 0);
  const cut10 = n => (n < 0 ? -1 : 1) * Math.floor(Math.abs(n) / 10) * 10;

  /* ---------- 비과세 · 감면 코드 → C · D 칸 ---------- */
  // 학원에서 주로 쓰는 것: P01 식대(월 20만) · Q02 보육수당 · O01 야간근로 · Q03/Q04 출산지원금
  const NONTAX = [
    ['G01', '비과세 학자금', 'C36', 'D25'], ['H05', '경호 · 승선수당', 'C37', 'D26'], ['H06', '유아 · 초중등 연구보조비', 'C38', 'D27', 20],
    ['H07', '고등교육법 연구보조비', 'C39', 'D28', 20], ['H08', '특별법 연구보조비', 'C40', 'D29', 20], ['H09', '연구기관 등', 'C41', 'D30', 20],
    ['H10', '기업부설연구소', 'C42', 'D31', 20], ['H14', '보육교사 근무환경개선비', 'C43', 'D32'], ['H15', '사립유치원 교사 인건비', 'C44', 'D33'],
    ['H11', '취재수당', 'C45', 'D34', 20], ['H12', '벽지수당', 'C46', 'D35', 20], ['H13', '재해관련급여', 'C47', 'D36'],
    ['H16', '지방이전 이주수당', 'C48', 'D37', 20], ['H17', '종교활동비', 'C49', 'D38'], ['I01', '외국정부 등 근무자', 'C50', 'D39'],
    ['K01', '외국주둔군인 등', 'C51', 'D40'], ['M01', '국외근로 100만원', 'C52', 'D41', 100], ['M04', '국외근로 500만원', 'C53', 'D42', 500],
    ['M03', '국외근로', 'C54', 'D43'], ['O01', '야간근로수당', 'C55', 'D44'], ['P01', '식사대', 'C56', 'D45', 20], ['Q02', '보육수당(6세 이하)', 'C57', 'D46'],
    ['Q03', '출산지원금(1회)', 'C58', 'D47'], ['Q04', '출산지원금(2회)', 'C59', 'D48'], ['W01', '임원 등 할인제도', 'C60', 'D49'],
    ['R10', '근로장학금', 'C61', 'D50'], ['R11', '직무발명보상금', 'C62', 'D51'], ['S01', '주식매수선택권', 'C63', 'D52'],
    ['U01', '벤처기업 주식매수선택권', 'C64', 'D53'], ['Y02', '우리사주조합인출금 50%', 'C65ⓐ', 'D54ⓐ'], ['Y03', '우리사주조합인출금 75%', 'C65ⓑ', 'D54ⓑ'],
    ['Y04', '우리사주조합인출금 100%', 'C65ⓒ', 'D54ⓒ'], ['Y22', '전공의 수련 보조수당', 'C66', 'D55']];
  const RELIEF = [
    ['T01', '외국인기술자 감면(50%)', 'C67ⓐ', 'D56ⓐ', 0.5, 'C118'], ['T02', '외국인기술자 감면(70%)', 'C67ⓑ', 'D56ⓑ', 0.7, 'C118'],
    ['T30', '성과공유 중소기업 경영성과급(50%)', 'C68', 'D57', 0.5, 'C118'], ['T40', '중소기업 성과보상기금(50%)', 'C69ⓐ', 'D58ⓐ', 0.5, 'C118'],
    ['T41', '중견기업 성과보상기금(30%)', 'C69ⓑ', 'D58ⓑ', 0.3, 'C118'], ['T42', '중소기업 청년 성과보상기금(90%)', 'C69ⓒ', 'D58ⓒ', 0.9, 'C118'],
    ['T43', '중견기업 청년 성과보상기금(50%)', 'C69ⓓ', 'D58ⓓ', 0.5, 'C118'], ['T50', '내국인 우수인력 국내복귀(50%)', 'C70', 'D59', 0.5, 'C118'],
    ['T12', '중소기업 취업자 감면(70% · 고령 · 장애 · 경력단절)', 'C71ⓐ', 'D60ⓐ', 0.7, 'C119'], ['T13', '중소기업 취업자 감면(90% · 청년)', 'C71ⓑ', 'D60ⓑ', 0.9, 'C119'],
    ['T20', '조세조약상 교직자 감면', 'C72', 'D61', 1, 'C120']];
  const REL = { 0: '본인', 1: '소득자의 직계존속', 2: '배우자의 직계존속', 3: '배우자', 4: '자녀 · 손자녀 · 입양자', 5: '그 밖의 직계비속', 6: '형제자매', 7: '수급자', 8: '위탁아동' };
  const SAVE_KIND = { 11: '퇴직연금(근로자퇴직급여보장법)', 12: '퇴직연금(과학기술인공제)', 21: '개인연금저축(2000년 이전 가입)', 22: '연금저축', 31: '청약저축', 32: '주택청약종합저축', 34: '근로자주택마련저축', 61: '중소기업창업투자조합 출자', 71: 'ISA 만기 → 연금저축', 72: 'ISA 만기 → 퇴직연금', 81: '청년형 장기집합투자증권저축', 82: '국민성장집합투자증권저축' };
  const GIFT_KIND = { 10: '특례기부금', 20: '정치자금기부금', 40: '일반기부금(종교단체 외)', 41: '일반기부금(종교단체)', 42: '우리사주조합기부금', 43: '고향사랑기부금(일반)', 44: '고향사랑기부금(특별재난지역)' };
  // 금융기관 코드 (제출요령 F 레코드 금융회사 코드표)
  const BANKS = [["110","새마을금고"],["130","신용협동조합"],["150","사단법인 과학기술인공제회"],["170","신한투자증권(주)(구. 신한금융투자(주))"],["171","노무라금융투자"],["190","농협중앙회 및 산하기관"],["210","수산업협동조합중앙회 및 산하기관"],["230","산림조합"],["250","저축은행(구. 상호저축은행)"],["270","자산운용 금융회사 전체"],["301","한국산업은행"],["302","주식회사 한국씨티은행"],["303","(주)한국스탠다드차타드제일은행"],["304","(주)우리은행"],["305","(구. (주)한국외환은행)"],["306","(주)국민은행"],["307","중소기업은행"],["308","(주)신한은행"],["311","(주)광주은행"],["312","(주)전북은행"],["313","(주)대구은행"],["314","(주)부산은행"],["315","(주)경남은행"],["316","(주)제주은행"],["317","홍콩상하이은행(주)(HSBC은행)"],["318","중국건설은행"],["350","우정사업본부"],["401","케이비생명보험 주식회사"],["402","교보생명보험(주)"],["403","오렌지라이프생명보험주식회사(구. 아이엔지생명보험주식회사)"],["404","흥국생명보험(주)"],["405","삼성생명보험(주)"],["406","신한생명보험(주)"],["407","라이나생명보험(주)"],["408","푸본현대생명(구.현대라이프생명보험(주)(녹십자생명보험))"],["409","대한생명보험(주)"],["410","뉴욕생명보험주식회사"],["411","메트라이프생명보험(주)"],["412","DB생명보험(주)(구. 동부생명보험 (주))"],["413","동양생명보험(주)"],["414","피씨에이생명보험(주)"],["415","에이비엘생명보험(구. 알리안츠생명보험(주))"],["416","미래에셋생명보험(주)"],["417","KDB생명보험주식회사(금호생명)"],["418","DGB 생명(구. 우리아비바생명보험주식회사)"],["419","MG손해보험(구. 그린손해보험(주))"],["420","롯데손해보험주식회사"],["421","한화손해보험(주)"],["422","(주) KB 손해보험(구. 엘아이지손해보험 (주))"],["423","아메리카인터내셔날어슈어런스캄파니"],["424","흥국화재해상보험(주)"],["425","제일화재해상보험(주)"],["426","메리츠화재해상보험주식회사"],["427","DB손해보험(주)(구. 동부화재해상보험 (주))"],["428","삼성화재해상보험(주)"],["429","현대해상화재보험(주)"],["430","아이비케이연금보험(주)"],["431","NH 농협생명보험(주)"],["432","농협손해보험(주)"],["433","하나생명보험(주)"],["434","한화생명보험(주)"],["435","푸르덴셜생명보험(주)"],["436","교보라이프플래닛생명보험(주)"],["437","에이스아메리칸화재해상보험(주)"],["438","하나손해보험주식회사(구. 더케이손해보험(주)"],["439","한화자산운용주식회사"],["451","에셋플러스자산운용주식회사"],["452","(구. 메리츠자산운용주식회사)"],["501","미래에셋증권주식회사"],["502","이베스트투자증권(주)(구. 이트레이드증권(주))"],["503","키움증권(주)"],["504","토러스 투자증권(주)"],["505","아이비케이투자증권(주)"],["506","케이프투자증권 주식회사(구. 엘아이지투자증권 ㈜))"],["507","애플투자증권주식회사"],["508","우리투자증권(주)"],["509","교보증권(주)"],["510","한국투자증권(주)"],["511","미래에셋대우 주식회사(구. 대우증권(주))"],["512","하나증권(구. 하나금융투자)"],["513","부국증권(주)"],["514","대신증권(주)"],["515","신영증권(주)"],["516","주식회사 골든브릿지투자증권"],["517","한양증권(주)"],["518","한화증권주식회사"],["519","메리츠종합금융증권(주)"],["520","케이비증권 주식회사(구. 현대증권(주))"],["521","유진투자증권(주)"],["522","현대차투자증권(구. 에이치엠씨투자증권주식회사)"],["523","한화투자증권(푸르덴셜투자증권)"],["524","에스케이증권주식회사"],["525","솔로몬투자증권 주식회사"],["526","케이비증권 주식회사(구. 케이비투자증권(주))"],["527","DB금융투자(주)(구. 동부증권(주))"],["528","엔에이치투자증권(주)"],["529","삼성증권주식회사"],["530","한맥투자증권(주)"],["531","리딩투자증권 주식회사"],["532","(주)카카오페이증권(구.바로투자증권(주))"],["533","주식회사 아이엠증권(구. 하이투자증권(주))"],["534","JP모간증권"],["535","메리린치증권"],["536","에스지증권"],["537","다이와증권캐피탈마켓"],["538","코리아RB증권"],["539","비엔지증권"],["540","흥국증권"],["541","비엔피파리바증권"],["542","KTB투자증권"],["543","BOS증권"],["544","(주)BS투자증권"],["545","㈜펀드온라인코리아"],["546","현대캐피탈"],["547","한국주택금융공사"],["548","케이뱅크"],["549","카카오뱅크"],["550","한국포스증권 주식회사"],["551","토스뱅크"],["552","토스증권 주식회사"],["601","유안타증권(구. 동양종합금융증권 (주))"],["701","근로복지공단"],["901","국가보훈처"]];
  const EDU_KIND = { 1: '본인', 2: '취학 전 아동', 3: '초 · 중 · 고등학생', 4: '대학생' };
  const MED_PROOF = { 1: '국세청 간소화 자료', 2: '건강보험공단 의료비부담명세서', 3: '진료비 · 약제비 계산서', 4: '장기요양급여비용 명세서', 5: '그 밖의 의료비 영수증' };
  const MORT = [['m94a', 'C94ⓐ', '2011년 이전 차입 · 15년 미만', 600], ['m94b', 'C94ⓑ', '2011년 이전 차입 · 15~29년', 1000], ['m94c', 'C94ⓒ', '2011년 이전 차입 · 30년 이상', 1500],
    ['m95a', 'C95ⓐ', '2011년 이전 · 15년 이상 · 고정금리이면서 비거치', 2000], ['m95b', 'C95ⓑ', '2011년 이전 · 15년 이상 · 고정금리 또는 비거치', 1800],
    ['m96a', 'C96ⓐ', '2012년 이후 · 15년 이상 · 고정금리이면서 비거치', 2000], ['m96b', 'C96ⓑ', '2012년 이후 · 15년 이상 · 고정금리 또는 비거치', 1800],
    ['m96c', 'C96ⓒ', '2012년 이후 · 15년 이상 · 그 밖의 대출', 800], ['m96d', 'C96ⓓ', '2012년 이후 · 10~15년 · 고정금리 또는 비거치', 600]];

  /* ---------- 나이 (귀속연도 기준, 생년월일 'YYYY-MM-DD') ---------- */
  const born = p => String(p.birth || '').slice(0, 10);
  const bornLE = (p, y) => !!born(p) && born(p) <= `${y}-12-31`;
  const bornGE = (p, y) => !!born(p) && born(p) >= `${y}-01-01`;
  // [E11] 기본공제 나이: 20세 이하(Y-20년 1/1 이후 출생) · 60세 이상(Y-60년 12/31 이전 출생), 장애인은 나이 상관없음
  const ageBasicOk = (p, Y) => ['0', '3', '7'].includes(String(p.rel)) || !!p.disabled || (String(p.rel) === '8' ? bornGE(p, Y - 18) : (bornGE(p, Y - 20) || bornLE(p, Y - 60)));
  const isSenior = (p, Y) => bornLE(p, Y - 70);               // [E14] 70세 이상
  const isChildCredit = (p, Y) => bornLE(p, Y - 10);          // [E17] 9세 이상(2017년생 제외: Y-10년 12/31 이전 출생, 정오표 26.08.13)
  const medSpecialPerson = (p, Y) => String(p.rel) === '0' || !!p.disabled || bornGE(p, Y - 6) || bornLE(p, Y - 65) || !!p.medSpecial; // 본인 · 6세 이하 · 65세 이상 · 장애인 · 건강보험산정특례자

  // 근로소득공제 [C77]
  function wageDeduct(g) {
    const d = g <= 500 * M ? g * 0.7 : g <= 1500 * M ? 350 * M + (g - 500 * M) * 0.4 : g <= 4500 * M ? 750 * M + (g - 1500 * M) * 0.15
      : g <= 10000 * M ? 1200 * M + (g - 4500 * M) * 0.05 : 1475 * M + (g - 10000 * M) * 0.02;
    return fl(min(d, 2000 * M));
  }
  // 산출세액 [C116]
  const BRACKETS = [[1400 * M, 0.06, 0], [5000 * M, 0.15, 1260000], [8800 * M, 0.24, 5760000], [15000 * M, 0.35, 15440000], [30000 * M, 0.38, 19940000], [50000 * M, 0.40, 25940000], [100000 * M, 0.42, 35940000], [Infinity, 0.45, 65940000]];
  function incomeTax(base) { for (const [lim, r, d] of BRACKETS) if (base <= lim) return fl(base * r - d); return 0; }
  // 근로소득세액공제 [C123]
  function wageCredit(tax, gross) {
    const c = tax <= 130 * M ? tax * 0.55 : 715000 + (tax - 130 * M) * 0.3;
    const lim = gross <= 3300 * M ? 74 * M : gross <= 7000 * M ? max(66 * M, 74 * M - (gross - 3300 * M) * 0.008)
      : gross <= 12000 * M ? max(50 * M, 66 * M - (gross - 7000 * M) * 0.5) : max(20 * M, 50 * M - (gross - 12000 * M) * 0.5);
    return fl(min(c, lim));
  }
  // 기부금 발생연도별 공제율 (누적 금액 기준 구간) [C141ⓑ~C144ⓑ]
  function giftTiers(y) {
    if (y <= 2018) return [[2000 * M, 0.15], [Infinity, 0.30]];
    if (y <= 2020) return [[1000 * M, 0.15], [Infinity, 0.30]];
    if (y <= 2022) return [[1000 * M, 0.20], [Infinity, 0.35]];
    if (y === 2024) return [[1000 * M, 0.15], [3000 * M, 0.30], [Infinity, 0.40]];
    return [[1000 * M, 0.15], [Infinity, 0.30]];
  }
  // 누적 at부터 amt만큼 공제할 때 세액
  function tierCredit(y, at, amt) {
    let c = 0, lo = 0;
    for (const [hi, r] of giftTiers(y)) { const a = max(0, min(at + amt, hi) - max(at, lo)); c += a * r; lo = hi; }
    return c;
  }

  /* ---------- 한 사람 계산 ----------
     x = {
       year, emp: { name, female, foreign, head '1'|'2'|'3', settle '1' 계속 | '2' 중도퇴사, start, end 'YYYY-MM-DD', religious,
                    pay 급여, bonus 상여, recog 인정상여, stock 주식매수선택권행사이익, esop 우리사주인출금, execOver 임원퇴직한도초과, invent 직무발명보상금,
                    nontax { 코드: 금액 }, relief { 코드: 감면소득 }, reliefFrom, reliefTo,
                    paid { it 소득세, lt 지방소득세, ag 농특세 } 주(현) 기납부, special { it, lt, ag } 납부특례 },
       prev: [{ name 상호, bizNo, union 납세조합, religious, start, end, pay, bonus, recog, stock, esop, execOver, invent, nontax, relief, reliefFrom, reliefTo, tax { it, lt, ag } 결정세액 }],
       ins: { np 국민연금, gov 공무원연금, mil 군인연금, school 사학연금, post 별정우체국연금 },
       fam: [{ rel, name, birth, foreign, basic, disabled ''|'1'|'2'|'3', woman, single, adopt 출산·입양, order 몇째, eduKind, marriage, medSpecial 건강보험산정특례자,
               nts { hi, ei, ins, insDis, med, medPre, medInf, medRefund, edu, eduDis, card, debit, cash, culture, market, transit },   ← 국세청 간소화 자료
               etc { hi, ei, ins, insDis, medRefund, edu, eduDis, card, debit, culture, market, transit },                              ← 간소화 밖 자료
               medPay [{ biz, name, proof '2'~'5', cnt, amt, kind 'gen'|'pre'|'inf' }] }],                                        ← 간소화 밖 의료비 지급처
       saves: [{ kind, bank 코드, bankName, acct, paid, year 투자연도, inv '1'|'2'|'3', join 가입일, months }],
       rents: [{ lessor, lessorId, type '1'~'8', area, addr, from, to, amount }],                   ← 월세
       loans: [{ lender, lenderId, from, to, rate, total, principal, interest, lessor, lessorId, type, area, addr, rfrom, rto, deposit }], ← 거주자 간 주택임차차입금
       house: { lenderRepay 대출기관 주택임차차입금 원리금상환액, m94a … m96d 장기주택저당차입금 이자상환액, noHouse 무주택 },
       misc: { smallBiz 소기업공제부금, esopContrib 우리사주출연금, esopVenture, wageCut 임금삭감액, taxLaw 소득세법 감면세액(C117), union 납세조합공제(C147), houseLoanCredit 주택차입금(C148), foreignTax 외국납부(C149), stdOnly 표준세액공제만 },
       gifts: [{ who 가족 번호, kind 코드, form '1' 금전 | '2' 현물, biz, org, cnt, amt, incentive 기부장려금, nts }],     ← 해당 연도 기부(I)
       carry: [{ kind '10'|'40'|'41', year, amt, used 전년까지 공제된 금액 }],                              ← 이월 기부금(H)
       births: [{ child, birth, date 지급받은 날, amt, round '1'|'2', biz 지급처 }]                         ← 출산지원금(K)
     } */
  function calc(x) {
    const Y = +x.year || Y0, e = x.emp || {}, prev = x.prev || [], fam = (x.fam && x.fam.length ? x.fam : [{ rel: '0', name: e.name, basic: true }]).map(p => ({ ...p, nts: p.nts || {}, etc: p.etc || {}, medPay: p.medPay || [] }));
    const misc = x.misc || {}, house = x.house || {}, ins = x.ins || {}, saves = (x.saves || []).filter(s => n0(s.paid) > 0), rents = (x.rents || []).filter(r => n0(r.amount) > 0), loans = (x.loans || []).filter(l => n0(l.total) > 0);
    const C = {}, warn = [], err = [];
    const self = fam[0]; self.rel = '0'; self.basic = true;
    // ----- 근무처별 소득 [C26~C35]
    const INC = [['pay', 26], ['bonus', 27], ['recog', 28], ['stock', 29], ['esop', 30], ['execOver', 31], ['invent', 32]];
    INC.forEach(([k, n]) => (C['C' + n] = n0(e[k])));
    C.C33 = 0; C.C34 = 0;
    C.C35 = sum(INC, ([, n]) => C['C' + n]);
    const months = (a, b) => { if (!a || !b) return 12; const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number); return max(1, (y2 - y1) * 12 + m2 - m1 + 1); };
    const mon = months(e.start || `${Y}-01-01`, e.end || `${Y}-12-31`);
    NONTAX.forEach(([code, nm, c, , lim]) => {
      C[c] = n0((e.nontax || {})[code]);
      if (lim && C[c] > min(mon, 12) * lim * M) (C[c] > min(mon + 1, 12) * lim * M ? err : warn).push(`${nm}(${code})가 월 ${lim}만원 × ${mon}개월보다 많아요.`);
    });
    if (C.C55 > 240 * M) warn.push('야간근로수당 비과세는 1년 240만원까지예요(광산 · 일용 근로자 빼고).');
    C.C73 = sum(NONTAX.filter(([, , c]) => !c.startsWith('C65')), ([, , c]) => C[c]); // [C73] C65 제외
    RELIEF.forEach(([code, , c]) => (C[c] = n0((e.relief || {})[code])));
    C.C74 = sum(RELIEF, ([, , c]) => C[c]); C.C75 = 0;
    // 종(전) 근무처
    const D = prev.map((p, i) => {
      const d = { name: p.name, bizNo: String(p.bizNo || '').replace(/\D/g, ''), union: !!p.union, religious: !!p.religious, start: p.start || `${Y}-01-01`, end: p.end || `${Y}-12-31`, reliefFrom: p.reliefFrom, reliefTo: p.reliefTo, seq: i + 1 };
      INC.forEach(([k, n]) => (d['D' + (n - 11)] = n0(p[k])));
      d.D22 = 0; d.D23 = 0; d.D24 = sum(INC, ([, n]) => d['D' + (n - 11)]);
      NONTAX.forEach(([code, , , dd]) => (d[dd] = n0((p.nontax || {})[code])));
      d.D62 = sum(NONTAX.filter(([, , , dd]) => !dd.startsWith('D54')), ([, , , dd]) => d[dd]);
      RELIEF.forEach(([code, , , dd]) => (d[dd] = n0((p.relief || {})[code])));
      d.D63 = sum(RELIEF, ([, , , dd]) => d[dd]);
      d['D64ⓐ'] = n0((p.tax || {}).it); d['D64ⓑ'] = n0((p.tax || {}).lt); d['D64ⓒ'] = n0((p.tax || {}).ag);
      return d;
    });
    const Dsum = k => sum(D, d => d[k] || 0);
    // ----- 정산명세 [C76~C78]
    C.C76 = C.C35 + Dsum('D24');
    const G = C.C76;
    C.C77 = wageDeduct(G);
    C.C78 = max(0, G - C.C77);
    // ----- 인적공제 [C79~C85] (가족 표에서)
    fam.forEach((p, i) => {
      p.rel = String(p.rel ?? (i ? '4' : '0'));
      if (p.basic && !ageBasicOk(p, Y)) { warn.push(`${p.name || REL[p.rel]}: 나이 기준(20세 이하 · 60세 이상)이 아니라 기본공제에서 뺐어요. 장애인이면 장애인 칸을 골라 주세요.`); p.basic = false; }
      p.senior = !!p.basic && isSenior(p, Y);
      p.childOk = !!p.basic && ['4', '8'].includes(p.rel) && isChildCredit(p, Y);
      if (p.disabled && !p.basic) p.disabled = '';
      if (p.adopt && !(p.basic && p.rel === '4')) p.adopt = false;
    });
    const basic = fam.filter(p => p.basic);
    C.C79 = 150 * M;
    C.C80 = basic.some(p => p.rel === '3') ? 150 * M : 0;
    C['C81ⓐ'] = basic.filter(p => !['0', '3'].includes(p.rel)).length; C['C81ⓑ'] = C['C81ⓐ'] * 150 * M;
    C['C82ⓐ'] = basic.filter(p => p.senior).length; C['C82ⓑ'] = C['C82ⓐ'] * 100 * M;
    C['C83ⓐ'] = basic.filter(p => p.disabled).length; C['C83ⓑ'] = C['C83ⓐ'] * 200 * M;
    const hasSpouseBasic = basic.some(p => p.rel === '3'), hasDesc = basic.some(p => ['4', '5'].includes(p.rel));
    if (self.single && (hasSpouseBasic || !hasDesc)) { warn.push('한부모 공제는 배우자가 없고 기본공제 대상 자녀가 있을 때만 돼요.'); self.single = false; }
    C.C85 = self.single ? 100 * M : 0;
    if (self.woman && (!e.female || C.C78 > 3000 * M || self.single)) { if (!self.single) warn.push('부녀자 공제는 여성이고 근로소득금액 3천만원 이하일 때만 돼요.'); self.woman = false; }
    C.C84 = self.woman ? 50 * M : 0;
    // ----- 연금보험료 [C86~C90]
    [['C86', 'np'], ['C87', 'gov'], ['C88', 'mil'], ['C89', 'school'], ['C90', 'post']].forEach(([c, k]) => { C[c + 'ⓐ'] = n0(ins[k]); C[c + 'ⓑ'] = C[c + 'ⓐ']; });
    // ----- 특별소득공제: 건강 · 고용보험 [C91 · C92] (본인 간소화 + 그 밖)
    const both = (p, k) => n0(p.nts[k]) + n0(p.etc[k]);
    // ----- 주택자금 [C93~C96] + 주택마련저축 [C103~C105] (총 400만원 · 종합한도)
    const rate = G <= 5500 * M ? 0.15 : 0.12;
    saves.forEach(s => (s.kind = String(s.kind)));
    const SK = k => saves.filter(s => s.kind === k);
    const savingDed = (k, cap) => sum(SK(k), s => (s.ded = fl(min(n0(s.paid), cap * M) * 0.4)));
    const isMember = String(e.head || '1') === '2';
    let c103 = G <= 7000 * M && !isMember ? min(savingDed('31', 300), 120 * M) : (savingDed('31', 300), 0);
    let c104 = G <= 7000 * M && !isMember ? min(savingDed('32', 300), 120 * M) : (savingDed('32', 300), 0);
    let c105 = !isMember ? min(savingDed('34', 180), 72 * M) : (savingDed('34', 180), 0);
    if (isMember && (SK('31').length || SK('32').length || SK('34').length)) warn.push('주택마련저축 공제는 세대주 · 세대주의 배우자만 받아요(세대원 X).');
    if (G > 7000 * M && (SK('31').length || SK('32').length)) warn.push('청약저축 · 주택청약종합저축 공제는 총급여 7천만원 이하만 받아요.');
    loans.forEach(l => (l.ded = G <= 5000 * M ? fl(n0(l.total) * 0.4) : 0));
    if (G > 5000 * M && loans.length) warn.push('거주자 간 주택임차차입금 공제는 총급여 5천만원 이하만 받아요.');
    let c93a = fl(n0(house.lenderRepay) * 0.4), c93b = sum(loans, l => l.ded);
    // 주택임차차입금 + 주택마련저축 400만원 한도 → 저축부터 줄여요
    let over = c93a + c93b + c103 + c104 + c105 - 400 * M;
    for (const k of ['c105', 'c104', 'c103', 'c93b', 'c93a']) { if (over <= 0) break; const v = { c105, c104, c103, c93b, c93a }[k], cut = min(v, over); over -= cut; if (k === 'c105') c105 -= cut; else if (k === 'c104') c104 -= cut; else if (k === 'c103') c103 -= cut; else if (k === 'c93b') c93b -= cut; else c93a -= cut; }
    const mort = {};
    MORT.forEach(([k, c, , cap]) => (mort[c] = min(n0(house[k]), cap * M)));
    const mortCaps = MORT.filter(([, c]) => mort[c] > 0).map(([, , , cap]) => cap * M);
    if (mortCaps.length) { // 종합한도 = 금액이 있는 칸 한도 중 가장 큰 것
      let o = c93a + c93b + sum(Object.values(mort)) + c103 + c104 + c105 - max(...mortCaps);
      for (const [, c] of MORT.slice().reverse()) { if (o <= 0) break; const cut = min(mort[c], o); mort[c] -= cut; o -= cut; }
    }
    // 장기주택저당 공제를 받으면 주택차입금 이자세액공제(C148)와 같이 못 받아요
    const special = { C91a: both(self, 'hi'), C92a: both(self, 'ei'), c93a, c93b, mort };
    // 신용카드 등 [C107]
    const cardPeople = fam.filter(p => ['0', '1', '2', '3', '4', '5'].includes(p.rel));
    const t = k => sum(cardPeople, p => both(p, k));
    const card = { credit: t('card'), debit: t('debit'), cash: sum(cardPeople, p => n0(p.nts.cash)), culture: t('culture'), market: t('market'), transit: t('transit') };
    if (G > 7000 * M && card.culture) { card.credit += card.culture; card.culture = 0; warn.push('총급여 7천만원 넘으면 문화 · 체육 사용분은 신용카드 등에 합쳐 계산해요.'); }
    const floor25 = G * 0.25, used = card.credit + card.debit + card.cash + card.culture + card.market + card.transit;
    const c1 = card.market * 0.4, c2 = card.transit * 0.4, c3 = card.culture * 0.3, c4 = (card.cash + card.debit) * 0.3, c5 = card.credit * 0.15;
    const s15 = card.credit, s30 = card.debit + card.cash + card.culture;
    const c6 = floor25 <= s15 ? floor25 * 0.15 : floor25 <= s15 + s30 ? s15 * 0.15 + (floor25 - s15) * 0.3 : s15 * 0.15 + s30 * 0.3 + (floor25 - s15 - s30) * 0.4;
    const c7 = used < floor25 ? 0 : max(c1 + c2 + c3 + c4 + c5 - c6, 0);
    const kids = basic.filter(p => ['4', '8'].includes(p.rel)).length, kidAdd = kids === 0 ? 0 : kids === 1 ? 50 * M : 100 * M;
    const c8 = G <= 7000 * M ? 300 * M + kidAdd : 250 * M + kidAdd / 2;
    const c9 = c7 - c8 <= 0 ? 0 : G <= 7000 * M ? min(c7 - c8, c1 + c2 + c3, 300 * M) : min(c7 - c8, c1 + c2, 200 * M);
    const c107 = fl(min(c7, c8) + c9);
    // 투자조합 출자 [C106] (벤처 → 조합 순, 3천만 100% · 5천만 70% · 넘는 것 30%, 종합소득금액 50%)
    let venture = 0, union = 0;
    for (const yy of [...new Set(SK('61').map(s => +s.year))]) {
      const v = sum(SK('61').filter(s => +s.year === yy && String(s.inv) === '2'), s => n0(s.paid));
      venture += min(v, 3000 * M) + max(0, min(v, 5000 * M) - 3000 * M) * 0.7 + max(0, v - 5000 * M) * 0.3;
      union += sum(SK('61').filter(s => +s.year === yy && String(s.inv) === '1'), s => n0(s.paid)) * 0.1 + min(sum(SK('61').filter(s => +s.year === yy && String(s.inv) === '3'), s => n0(s.paid)) * 0.1, 500 * M);
    }
    SK('61').forEach(s => (s.ded = 0));
    const misc106 = { venture: fl(venture), union: fl(union) };
    // 국민성장펀드 [C111]
    const g82 = sum(SK('82'), s => n0(s.paid));
    const c111raw = g82 <= 3000 * M ? g82 * 0.4 : g82 <= 5000 * M ? (g82 - 3000 * M) * 0.2 + 1200 * M : g82 <= 7000 * M ? (g82 - 5000 * M) * 0.1 + 1600 * M : 1800 * M;
    SK('82').forEach(s => (s.ded = fl(g82 ? c111raw * n0(s.paid) / g82 : 0)));

    // ===== 여기부터 두 가지(특별공제 받기 / 표준세액공제)로 계산해 결정세액이 적은 쪽 =====
    function scenario(std) {
      const S = { ...C };
      S['C91ⓐ'] = std ? 0 : special.C91a; S['C91ⓑ'] = S['C91ⓐ'];
      S['C92ⓐ'] = std ? 0 : special.C92a; S['C92ⓑ'] = S['C92ⓐ'];
      S['C93ⓐ'] = std ? 0 : special.c93a; S['C93ⓑ'] = std ? 0 : special.c93b;
      MORT.forEach(([, c]) => (S[c] = std ? 0 : special.mort[c]));
      S.C97 = 0; S.C98 = 0;
      const mortSum = sum(MORT, ([, c]) => S[c]);
      S.C99 = S['C91ⓑ'] + S['C92ⓑ'] + S['C93ⓐ'] + S['C93ⓑ'] + mortSum;
      S.C100 = max(0, S.C78 - (S.C79 + S.C80 + S['C81ⓑ'] + S['C82ⓑ'] + S['C83ⓑ'] + S.C84 + S.C85 + S['C86ⓑ'] + S['C87ⓑ'] + S['C88ⓑ'] + S['C89ⓑ'] + S['C90ⓑ'] + S.C99));
      // 그 밖의 소득공제 [C101~C113]
      S.C101 = min(sum(SK('21'), s => (s.ded = fl(min(n0(s.paid), 180 * M) * 0.4))), 72 * M);
      const lim102 = S.C78 <= 4000 * M ? 600 : S.C78 <= 6000 * M ? 500 : S.C78 <= 10000 * M ? 400 : 200;
      S.C102 = min(n0(misc.smallBiz), lim102 * M);
      S.C103 = c103; S.C104 = c104; S.C105 = c105;
      S.C106 = fl(min(misc106.venture + misc106.union, S.C78 * 0.5));
      const ventureDed = min(misc106.venture, S.C106);
      S.C107 = c107;
      S.C108 = min(n0(misc.esopContrib), (misc.esopVenture ? 1500 : 400) * M);
      S.C109 = min(fl(n0(misc.wageCut) * 0.5), 1000 * M);
      S.C110 = G <= 8000 * M ? min(sum(SK('81'), s => (s.ded = fl(min(n0(s.paid), 600 * M) * 0.4))), 240 * M) : 0;
      S.C111 = fl(min(c111raw, S.C78));
      S.C112 = 0;
      S.C113 = S.C101 + S.C102 + S.C103 + S.C104 + S.C105 + S.C106 + S.C107 + S.C108 + S.C109 + S.C110 + S.C111;
      const capItems = S['C93ⓐ'] + S['C93ⓑ'] + mortSum + S.C102 + S.C103 + S.C104 + S.C105 + (S.C106 - ventureDed) + S.C107 + S.C108 + S.C111;
      S.C114 = S.C100 === 0 ? 0 : max(capItems - 2500 * M, 0);
      S.C115 = max(S.C100 - S.C113, 0) + S.C114;
      S.C116 = incomeTax(S.C115);
      // 세액감면 [C117~C122]
      const T = S.C116, rel = c => (G ? (S[c.replace(/^C/, 'C')] + Dsum(RELIEF.find(r => r[2] === c)[3])) / G : 0);
      S.C117 = min(n0(misc.taxLaw), T);
      S.C119 = G ? fl(min(T * rel('C71ⓐ') * 0.7 + T * rel('C71ⓑ') * 0.9, 200 * M)) : 0;
      S.C118 = G ? fl(sum(RELIEF.filter(r => r[5] === 'C118'), ([, , c, , r]) => (c === 'C68' ? (T - S.C119) : T) * rel(c) * r)) : 0;
      S.C120 = G ? fl(T * rel('C72')) : 0;
      S.C121 = 0;
      S.C122 = min(S.C117 + S.C118 + S.C119 + S.C120, T);
      // 세액공제 — 순서대로 남은 세액 안에서
      let room = T - S.C122;
      const take = v => { const a = min(fl(v), max(room, 0)); room -= a; return a; };
      S.C123 = take(T ? wageCredit(T, G) * (1 - S.C119 / T) : 0);
      S.C124 = take(self.marriage && !e.foreign ? 50 * M : 0);
      const kidN = fam.filter(p => p.childOk).length;
      S['C125ⓐ'] = kidN; S['C125ⓑ'] = take(kidN === 0 ? 0 : kidN === 1 ? 25 * M : 55 * M + (kidN - 2) * 40 * M);
      const born = fam.filter(p => p.adopt);
      S['C126ⓐ'] = born.length; S['C126ⓑ'] = take(sum(born, p => (+p.order >= 3 ? 70 : +p.order === 2 ? 50 : 30) * M));
      // 연금계좌 [C127~C130] — 연금저축 600만 먼저, 퇴직연금과 합쳐 900만
      const pay = k => sum(SK(k), s => n0(s.paid));
      const a129 = min(pay('22'), 600 * M), roomR = 900 * M - a129, a128 = min(pay('11'), roomR), a127 = min(pay('12'), roomR - a128);
      const isa71 = pay('71'), isa72 = pay('72');
      const r1 = 900 * M + min((isa71 + isa72) * 0.1, 300 * M) - (a127 + a128 + a129), r2 = 600 * M + min(isa71 * 0.1, 300 * M) - a129;
      const i3 = max(0, min(r1, isa72)), i4 = max(0, (pay('11') + pay('12') + isa72) > 0 ? min(r1 - i3, r2, isa71) : min(r2, isa71));
      const alloc = (k, total) => { let left = total; SK(k).forEach(s => { const a = min(n0(s.paid), left); left -= a; s.ded = fl(a * rate); }); return sum(SK(k), s => s.ded); };
      S['C127ⓐ'] = a127; S['C128ⓐ'] = a128; S['C129ⓐ'] = a129; S['C130ⓐ'] = fl(i3 + i4);
      S['C127ⓑ'] = take(alloc('12', a127)); S['C128ⓑ'] = take(alloc('11', a128)); S['C129ⓑ'] = take(alloc('22', a129));
      alloc('72', i3); alloc('71', i4);
      S['C130ⓑ'] = take(fl(S['C130ⓐ'] * rate));
      // 보장성보험 [C131 · C132]
      S['C131ⓐ'] = std ? 0 : min(sum(basic, p => both(p, 'ins')), 100 * M); S['C131ⓑ'] = take(S['C131ⓐ'] * 0.12);
      S['C132ⓐ'] = std ? 0 : min(sum(basic.filter(p => p.disabled), p => both(p, 'insDis')), 100 * M); S['C132ⓑ'] = take(S['C132ⓐ'] * 0.15);
      // 의료비 [C133] — 문턱(총급여 3%)을 ⑤ 본인 외 일반 → ①②⑥ → ③⑦ 미숙아 → ④⑧ 난임 순서로 넘어요
      const med = medCalc(fam, Y, G);
      S['C133ⓐ'] = std ? 0 : med.base; S['C133ⓑ'] = take(std ? 0 : med.credit);
      // 교육비 [C134]
      let edu = 0;
      fam.forEach(p => {
        const g = both(p, 'edu'), dis = both(p, 'eduDis');
        if (p.rel !== '0' && !p.basic) return;
        const k = String(p.eduKind || (p.rel === '0' ? '1' : ''));
        edu += ['1', '2'].includes(p.rel) ? 0 : k === '1' ? g : k === '4' ? min(g, 900 * M) : ['2', '3'].includes(k) ? min(g, 300 * M) : 0;
        edu += dis;
      });
      S['C134ⓐ'] = std ? 0 : edu; S['C134ⓑ'] = take(S['C134ⓐ'] * 0.15);
      // 기부금 [C135~C144] + 조정명세(H)
      const gf = giftCalc(x, S.C78, Y, std);
      S['C135ⓐ'] = gf.a135; S['C135ⓑ'] = take(gf.a135 * 100 / 110);
      S['C136ⓐ'] = gf.a136; S['C136ⓑ'] = take(min(gf.a136, max(0, 3000 * M - gf.a135)) * 0.15 + max(0, gf.a135 + gf.a136 - 3000 * M) * 0.25);
      S['C137ⓐ'] = gf.a137; S['C137ⓑ'] = take(gf.a137 * 100 / 110);
      S['C138ⓐ'] = gf.a138; S['C138ⓑ'] = take(gf.a138 * 0.4);
      S['C139ⓐ'] = gf.a139; S['C139ⓑ'] = take(gf.a139 * 0.3);
      S['C140ⓐ'] = gf.a140; S['C140ⓑ'] = take(gf.a140 * 0.15);
      S.C146 = std ? take(13 * M) : 0;
      S.C147 = take(min(n0(misc.union), 100 * M));
      S.C148 = take(mortSum || S['C93ⓐ'] || S['C93ⓑ'] || S.C103 || S.C104 || S.C105 ? 0 : n0(misc.houseLoanCredit));
      S.C149 = take(n0(misc.foreignTax));
      // 월세 [C150] — 총급여 8천만원 이하, 1,000만원 한도, 17%(5,500만원 이하) · 15%, 170만원 한도
      const rentAll = sum(rents, r => n0(r.amount));
      S['C150ⓐ'] = std || G > 8000 * M ? 0 : min(rentAll, 1000 * M);
      const rr = G <= 5500 * M ? 0.17 : 0.15;
      S['C150ⓑ'] = take(min(S['C150ⓐ'] * rr, 170 * M));
      rents.forEach(r => (r.credit = rentAll && S['C150ⓐ'] ? fl(min(n0(r.amount) * rr, 170 * M) * (S['C150ⓑ'] / max(1, fl(min(S['C150ⓐ'] * rr, 170 * M))))) : 0));
      // 특례 · 우리사주 · 일반 기부금 세액공제(공제순서 · 발생연도 공제율, 못 받은 것은 이월)
      const g2 = gf.apply(room);
      S['C141ⓐ'] = g2.a141; S['C141ⓑ'] = take(g2.b141);
      S['C142ⓐ'] = g2.a142; S['C142ⓑ'] = take(g2.b142);
      S['C143ⓐ'] = g2.a143; S['C143ⓑ'] = take(g2.b143);
      S['C144ⓐ'] = g2.a144; S['C144ⓑ'] = take(g2.b144);
      S.C145 = sum(['C131ⓑ', 'C132ⓑ', 'C133ⓑ', 'C134ⓑ', 'C135ⓑ', 'C136ⓑ', 'C137ⓑ', 'C138ⓑ', 'C139ⓑ', 'C140ⓑ', 'C141ⓑ', 'C142ⓑ', 'C143ⓑ', 'C144ⓑ'], k => S[k]);
      S.C151 = S.C123 + S.C124 + S['C125ⓑ'] + S['C126ⓑ'] + S['C127ⓑ'] + S['C128ⓑ'] + S['C129ⓑ'] + S['C130ⓑ'] + S.C145 + S.C146 + S.C147 + S.C148 + S.C149 + S['C150ⓑ'];
      // 결정세액 [C152]
      S['C152ⓐ'] = max(0, T - S.C122 - S.C151);
      S['C152ⓑ'] = fl(S['C152ⓐ'] * 0.1);
      S['C152ⓒ'] = fl(S.C148 * 0.2);
      S.C153 = G ? min(999, Math.round(S['C152ⓐ'] / G * 1000)) : 0;
      return { S, gifts: g2.rows, med, giftWarn: gf.warn };
    }
    const A = scenario(false), B = scenario(true);
    const useStd = !!misc.stdOnly || B.S['C152ⓐ'] < A.S['C152ⓐ'];
    const pick = scenario(useStd); // 고른 쪽을 한 번 더 — 저축 · 월세 줄마다 공제액(F · G 레코드)이 고른 쪽 값이 되게
    const S = pick.S;
    S.std = useStd;
    // 기납부 · 납부특례 · 차감징수 [C154~C156]
    S['C154ⓐ'] = n0((e.paid || {}).it); S['C154ⓑ'] = n0((e.paid || {}).lt); S['C154ⓒ'] = n0((e.paid || {}).ag);
    S['C155ⓐ'] = n0((e.special || {}).it); S['C155ⓑ'] = n0((e.special || {}).lt); S['C155ⓒ'] = n0((e.special || {}).ag);
    const diff = k => S['C152' + k] - S['C154' + k] - Dsum('D64' + k) - S['C155' + k];
    let it = cut10(diff('ⓐ')); if (it >= 0 && it < 1000) it = 0;   // 소액부징수
    let lt = it === 0 ? 0 : cut10(diff('ⓑ'));
    let ag = cut10(diff('ⓒ')); if (ag >= 0 && ag < 1000) ag = 0;
    S['C156ⓐ'] = it < 0 ? 1 : 0; S['C156ⓐ#'] = Math.abs(it);
    S['C156ⓑ'] = lt < 0 ? 1 : 0; S['C156ⓑ#'] = Math.abs(lt);
    S['C156ⓒ'] = ag < 0 ? 1 : 0; S['C156ⓒ#'] = Math.abs(ag);
    if (!G) err.push('총급여가 0원이에요. 1년 급여를 넣어 주세요.');
    pick.giftWarn.forEach(w => warn.push(w));
    return { C: S, D, fam, saves, rents, loans, gifts: pick.gifts, med: pick.med, std: S.std, alt: { itemized: A.S['C152ⓐ'], standard: B.S['C152ⓐ'] },
      due: { it, lt, ag, total: it + lt + ag }, card: { used, floor: fl(floor25), ded: c107 }, warn: [...new Set(warn)], err };
  }

  // 의료비 [C133ⓐ · ⓑ] — 제출요령 ①~⑨ 그대로
  function medCalc(fam, Y, G) {
    const per = fam.map(p => { // 의료비는 나이 · 소득 상관없이 기본공제 대상자(부양가족) 모두
      const sp = medSpecialPerson(p, Y);
      const etcGen = sum(p.medPay.filter(m => (m.kind || 'gen') === 'gen'), m => n0(m.amt)), etcPre = sum(p.medPay.filter(m => m.kind === 'pre'), m => n0(m.amt)), etcInf = sum(p.medPay.filter(m => m.kind === 'inf'), m => n0(m.amt));
      const gen = n0(p.nts.med) + etcGen, pre = n0(p.nts.medPre) + etcPre, inf = n0(p.nts.medInf) + etcInf, refund = max(0, n0(p.nts.medRefund) + (+p.etc.medRefund || 0));
      p.medE = { ntsGen: sp ? 0 : n0(p.nts.med), ntsSp: sp ? n0(p.nts.med) : 0, ntsPre: n0(p.nts.medPre), ntsInf: n0(p.nts.medInf), ntsRefund: n0(p.nts.medRefund),
        etcGen: sp ? 0 : etcGen, etcSp: sp ? etcGen : 0, etcPre, etcInf, etcRefund: +p.etc.medRefund || 0 };
      return { self: p.rel === '0', sp, gen: sp ? 0 : gen, spc: sp ? gen : 0, pre, inf, refund };
    });
    // 실손보험금은 일반 → 본인등 → 미숙아 → 난임 순으로 빼요
    const net = q => { let r = q.refund; const g = max(q.gen - r, 0); r = max(r - q.gen, 0); const s = max(q.spc - r, 0); r = max(r - q.spc, 0); const p = max(q.pre - r, 0); r = max(r - q.pre, 0); const i = max(q.inf - r, 0); return { g, s, p, i }; };
    const self = per.filter(q => q.self).map(net), oth = per.filter(q => !q.self).map(net);
    const one = sum(self, q => q.g), two = sum(self, q => q.s), three = sum(self, q => q.p), four = sum(self, q => q.i);
    const five = sum(oth, q => q.g), six = sum(oth, q => q.s), seven = sum(oth, q => q.p), eight = sum(oth, q => q.i);
    const th = G * 0.03;
    let bGen = 0, bPre = 0, bInf = 0;
    if (five >= th) { bGen = one + two + min(five - th, 700 * M) + six; bPre = three + seven; bInf = four + eight; }
    else if (one + two + five + six >= th) { bGen = one + two + five + six - th; bPre = three + seven; bInf = four + eight; }
    else if (one + two + three + five + six + seven >= th) { bPre = three + seven - (th - (one + two + five + six)); bInf = four + eight; }
    else if (one + two + three + four + five + six + seven + eight >= th) { bInf = four + eight - (th - (one + two + three + five + six + seven)); }
    const base = fl(bGen + bPre + bInf);
    return { base, credit: fl(bGen * 0.15 + bPre * 0.2 + bInf * 0.3), parts: { gen: fl(bGen), pre: fl(bPre), inf: fl(bInf) }, spent: one + two + three + four + five + six + seven + eight, floor: fl(th) };
  }

  // 기부금: 정치 · 고향(앞부분 바로) + 특례 · 우리사주 · 일반(남은 세액 안에서 apply)
  function giftCalc(x, C78, Y, std) {
    const gifts = (x.gifts || []).filter(g => n0(g.amt) > 0), warn = [];
    const amtOf = g => n0(g.amt) - n0(g.incentive);
    const now = k => sum(gifts.filter(g => String(g.kind) === k), amtOf);
    // 정치자금 [C135 · C136] — 근로소득금액 한도
    const pol = now('20');
    const a135 = min(pol, 10 * M, C78), a136 = min(pol - a135, C78 - a135);
    // 고향사랑 [C137~C140] — 2천만원 한도, 앞 20만원은 일반 → 특별재난, 넘는 것은 특별재난 → 일반
    const h43 = now('43'), h44 = now('44');
    let hRoom = min(2000 * M, max(0, C78 - a135 - a136));
    const hAll = min(h43 + h44, hRoom);
    const a137 = min(hAll, 10 * M), a138 = min(hAll - a137, 10 * M);
    const first20 = a137 + a138, use43 = min(h43, first20), use44 = first20 - use43;
    let left = hAll - first20;
    const a139 = min(h44 - use44, left); left -= a139;
    const a140 = min(h43 - use43, left);
    const hometown = a137 + a138 + a139 + a140;
    // 특례(10) · 일반(40 · 41): 이월분(오래된 해부터) + 올해
    const chunks = [];
    const add = (kind, year, amt, usedBefore, label) => { const a = max(0, n0(amt) - n0(usedBefore)); if (a > 0) chunks.push({ kind, year: +year, total: n0(amt), before: n0(usedBefore), avail: a, label }); };
    (x.carry || []).forEach(c => add(String(c.kind), c.year, c.amt, c.used, 'carry'));
    ['10', '40', '41'].forEach(k => add(k, Y, now(k), 0, 'now'));
    const esop = now('42');
    chunks.sort((a, b) => a.year - b.year);
    const avail = k => sum(chunks.filter(c => c.kind === k), c => c.avail);
    // 공제 대상 금액(한도 안)
    const lim141 = max(0, C78 - a135 - a136 - hometown);
    let a141 = std ? 0 : min(avail('10'), lim141);
    const a142 = min(esop, max(0, (C78 - a135 - a136 - hometown - a141) * 0.3));
    const g = max(0, C78 - a135 - a136 - hometown - a141 - a142);
    const rel = avail('41'), nonRel = avail('40');
    const lim = rel > 0 ? g * 0.1 + min(g * 0.2, nonRel) : g * 0.3;
    let a143 = std ? 0 : min(nonRel, lim), a144 = std ? 0 : min(rel, max(0, lim - a143));
    // 종류마다 오래된 해부터 쓸 수 있는 만큼
    const takeKind = (k, amt) => { let r = amt; chunks.filter(c => c.kind === k).forEach(c => { c.use = min(c.avail, r); r -= c.use; }); };
    takeKind('10', a141); takeKind('40', a143); takeKind('41', a144);
    function apply(room) {
      // 공제율: 특례 → 우리사주 → 일반(종교 외) → 일반(종교), 누적 금액으로 구간
      const seq = [...chunks.filter(c => c.kind === '10'), { kind: '42', year: Y, use: a142, avail: a142 }, ...chunks.filter(c => c.kind === '40'), ...chunks.filter(c => c.kind === '41')];
      let at = 0, r = max(0, room);
      const b = { 10: 0, 42: 0, 40: 0, 41: 0 }, a = { 10: 0, 42: 0, 40: 0, 41: 0 };
      for (const c of seq) {
        const want = c.use || 0; if (!want) continue;
        const full = tierCredit(c.year, at, want);
        let u = want, cr = full;
        if (full > r) { // 세액이 모자라면 그만큼만 쓰고 나머지는 이월
          let lo = 0, hi = want; for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (tierCredit(c.year, at, mid) <= r) lo = mid; else hi = mid; }
          u = fl(lo); cr = tierCredit(c.year, at, u);
        }
        c.use = u; at += u; r -= fl(cr); b[c.kind] += cr; a[c.kind] += u;
      }
      // 조정명세(H) 줄: 올해 정치 · 고향 · 우리사주 + 특례 · 일반 덩어리
      const rows = [];
      const push = (kind, year, total, before, used) => {
        const avail = max(0, total - before), lost = max(0, avail - used);
        const carryable = ['10', '40', '41'].includes(kind) && year > Y - 10;
        rows.push({ kind, year, total, before, avail, used, gone: carryable ? 0 : lost, carry: carryable ? lost : 0 });
      };
      if (pol) push('20', Y, pol, 0, a135 + a136);
      if (h43) push('43', Y, h43, 0, use43 + a140);
      if (h44) push('44', Y, h44, 0, use44 + a139);
      if (esop) push('42', Y, esop, 0, seq.find(c => c.kind === '42').use);
      chunks.forEach(c => push(c.kind, c.year, c.total, c.before, c.use || 0));
      return { a141: a[10], a142: a[42], a143: a[40], a144: a[41], b141: fl(b[10]), b142: fl(b[42]), b143: fl(b[40]), b144: fl(b[41]), rows };
    }
    if (pol > a135 + a136 || h43 + h44 > hometown) warn.push('정치자금 · 고향사랑 기부금 중 한도를 넘는 부분은 공제받지 못해요(이월 안 됨).');
    return { a135, a136, a137, a138, a139, a140, apply, warn };
  }

  /* ---------- 파일 ---------- */
  const LAYOUT = {
  A: '1:X1 2:92 3:X3 4:98 5:91 6:X6 7:X20 8:X4 9:X10 10:X60 11:X30 12:X30 13:X15 14:X4 15:95 16:93 17:X1808',
  B: '1:X1 2:92 3:X3 4:96 5:X10 6:X60 7:X30 8:X13 9:X4 10:97 11:97 12:914 13:913 14:913 15:913 16:913 17:91 18:X1800',
  C: '1:X1 2:92 3:X3 4:96 5:X10 6:92 7:91 8:X2 9:91 10:X1 11:X30 12:91 13:X13 14:X2 15:X1 16:X1 17:X1 18:X4 19:X1 20:X10 21:X60 22:98 23:98 24:98 25:98 26:911 27:911 28:911 29:911 30:911 31:911 32:911 33:911 34:911 35:911 36:910 37:910 38:910 39:910 40:910 41:910 42:910 43:910 44:910 45:910 46:910 47:910 48:910 49:910 50:910 51:910 52:910 53:910 54:910 55:910 56:910 57:910 58:910 59:910 60:910 61:910 62:910 63:910 64:910 65ⓐ:910 65ⓑ:910 65ⓒ:910 66:910 67ⓐ:910 67ⓑ:910 68:910 69ⓐ:910 69ⓑ:910 69ⓒ:910 69ⓓ:910 70:910 71ⓐ:910 71ⓑ:910 72:910 73:910 74:910 75:910 76:911 77:910 78:911 79:98 80:98 81ⓐ:92 81ⓑ:98 82ⓐ:92 82ⓑ:98 83ⓐ:92 83ⓑ:98 84:98 85:910 86ⓐ:910 86ⓑ:910 87ⓐ:910 87ⓑ:910 88ⓐ:910 88ⓑ:910 89ⓐ:910 89ⓑ:910 90ⓐ:910 90ⓑ:910 91ⓐ:910 91ⓑ:910 92ⓐ:910 92ⓑ:910 93ⓐ:98 93ⓑ:98 94ⓐ:98 94ⓑ:98 94ⓒ:98 95ⓐ:98 95ⓑ:98 96ⓐ:98 96ⓑ:98 96ⓒ:98 96ⓓ:98 97:911 98:911 99:911 100:911 101:98 102:910 103:910 104:910 105:910 106:910 107:98 108:910 109:910 110:910 111:910 112:910 113:911 114:911 115:911 116:911 117:910 118:910 119:910 120:910 121:910 122:910 123:910 124:910 125ⓐ:92 125ⓑ:910 126ⓐ:92 126ⓑ:910 127ⓐ:910 127ⓑ:910 128ⓐ:910 128ⓑ:910 129ⓐ:910 129ⓑ:910 130ⓐ:910 130ⓑ:910 131ⓐ:910 131ⓑ:910 132ⓐ:910 132ⓑ:910 133ⓐ:910 133ⓑ:910 134ⓐ:910 134ⓑ:910 135ⓐ:910 135ⓑ:910 136ⓐ:911 136ⓑ:910 137ⓐ:911 137ⓑ:910 138ⓐ:911 138ⓑ:910 139ⓐ:911 139ⓑ:910 140ⓐ:911 140ⓑ:910 141ⓐ:911 141ⓑ:910 142ⓐ:911 142ⓑ:910 143ⓐ:911 143ⓑ:910 144ⓐ:911 144ⓑ:910 145:910 146:910 147:910 148:910 149:910 150ⓐ:910 150ⓑ:98 151:910 152ⓐ:911 152ⓑ:910 152ⓒ:910 153:93 154ⓐ:911 154ⓑ:910 154ⓒ:910 155ⓐ:911 155ⓑ:910 155ⓒ:910 156ⓐ:91 156ⓐ#:911 156ⓑ:91 156ⓑ#:910 156ⓒ:91 156ⓒ#:910 157:X36',
  D: '1:X1 2:92 3:X3 4:96 5:X10 6:X13 7:X1 8:X1 9:X60 10:X10 11:98 12:98 13:98 14:98 15:911 16:911 17:911 18:911 19:911 20:911 21:911 22:911 23:911 24:911 25:910 26:910 27:910 28:910 29:910 30:910 31:910 32:910 33:910 34:910 35:910 36:910 37:910 38:910 39:910 40:910 41:910 42:910 43:910 44:910 45:910 46:910 47:910 48:910 49:910 50:910 51:910 52:910 53:910 54ⓐ:910 54ⓑ:910 54ⓒ:910 55:910 56ⓐ:910 56ⓑ:910 57:910 58ⓐ:910 58ⓑ:910 58ⓒ:910 58ⓓ:910 59:910 60ⓐ:910 60ⓑ:910 61:910 62:910 63:910 64ⓐ:911 64ⓑ:910 64ⓒ:910 65:92 66:X1268',
  E: '1:X1 2:92 3:X3 4:96 5:X10 6:X13 7:X1 8:X1 9:X30 10:X13 11:X1 12:X1 13:X1 14:X1 15:X1 16:X1 17:X1 18:X1 19:X1 20:X1 21:910 22:910 23:910 24:910 25:910 26:910 27:910 28:910 29:910 30:910 31:910 32:910 33:910 34:910 35:910 36:910 37:910 38:913 39:910 40:910 41:910 42:910 43:910 44:910 45:910 46:910 47:910 48:910 49:910 50:91 50#:910 51:910 52:910 53:910 54:910 55:910 56:910 57:910 58:913 59:910 60:910 61:910 62:X1 63:X1 64:X30 65:X13 66:X1 67:X1 68:X1 69:X1 70:X1 71:X1 72:X1 73:X1 74:X1 75:X1 76:910 77:910 78:910 79:910 80:910 81:910 82:910 83:910 84:910 85:910 86:910 87:910 88:910 89:910 90:910 91:910 92:910 93:913 94:910 95:910 96:910 97:910 98:910 99:910 100:910 101:910 102:910 103:910 104:910 105:91 105#:910 106:910 107:910 108:910 109:910 110:910 111:910 112:910 113:913 114:910 115:910 116:910 117:X1 118:X1 119:X30 120:X13 121:X1 122:X1 123:X1 124:X1 125:X1 126:X1 127:X1 128:X1 129:X1 130:X1 131:910 132:910 133:910 134:910 135:910 136:910 137:910 138:910 139:910 140:910 141:910 142:910 143:910 144:910 145:910 146:910 147:910 148:913 149:910 150:910 151:910 152:910 153:910 154:910 155:910 156:910 157:910 158:910 159:910 160:91 160#:910 161:910 162:910 163:910 164:910 165:910 166:910 167:910 168:913 169:910 170:910 171:910 172:92 173:X557',
  F: '1:X1 2:92 3:X3 4:96 5:X10 6:X13 7:X2 8:X3 9:X60 10:X20 11:910 12:910 13:94 14:X1 15:98 16:92 17:X2 18:X3 19:X60 20:X20 21:910 22:910 23:94 24:X1 25:98 26:92 27:X2 28:X3 29:X60 30:X20 31:910 32:910 33:94 34:X1 35:98 36:92 37:X2 38:X3 39:X60 40:X20 41:910 42:910 43:94 44:X1 45:98 46:92 47:X2 48:X3 49:X60 50:X20 51:910 52:910 53:94 54:X1 55:98 56:92 57:X2 58:X3 59:X60 60:X20 61:910 62:910 63:94 64:X1 65:98 66:92 67:X2 68:X3 69:X60 70:X20 71:910 72:910 73:94 74:X1 75:98 76:92 77:X2 78:X3 79:X60 80:X20 81:910 82:910 83:94 84:X1 85:98 86:92 87:X2 88:X3 89:X60 90:X20 91:910 92:910 93:94 94:X1 95:98 96:92 97:X2 98:X3 99:X60 100:X20 101:910 102:910 103:94 104:X1 105:98 106:92 107:X2 108:X3 109:X60 110:X20 111:910 112:910 113:94 114:X1 115:98 116:92 117:X2 118:X3 119:X60 120:X20 121:910 122:910 123:94 124:X1 125:98 126:92 127:X2 128:X3 129:X60 130:X20 131:910 132:910 133:94 134:X1 135:98 136:92 137:X2 138:X3 139:X60 140:X20 141:910 142:910 143:94 144:X1 145:98 146:92 147:X2 148:X3 149:X60 150:X20 151:910 152:910 153:94 154:X1 155:98 156:92 157:92 158:X173',
  G: '1:X1 2:92 3:X3 4:96 5:X10 6:X13 7:X2 8:X60 9:X13 10:X1 11:95 12:X150 13:98 14:98 15:910 16:910 17:X60 18:X13 19:98 20:98 21:94 22:910 23:910 24:910 25:910 26:X60 27:X13 28:X1 29:95 30:X150 31:98 32:98 33:910 34:X60 35:X13 36:X1 37:95 38:X150 39:98 40:98 41:910 42:910 43:X60 44:X13 45:98 46:98 47:94 48:910 49:910 50:910 51:910 52:X60 53:X13 54:X1 55:95 56:X150 57:98 58:98 59:910 60:X60 61:X13 62:X1 63:95 64:X150 65:98 66:98 67:910 68:910 69:X60 70:X13 71:98 72:98 73:94 74:910 75:910 76:910 77:910 78:X60 79:X13 80:X1 81:95 82:X150 83:98 84:98 85:910 86:92 87:X12',
  H: '1:X1 2:92 3:X3 4:96 5:X10 6:X13 7:91 8:X30 9:X2 10:94 11:913 12:913 13:913 14:913 15:913 16:913 17:913 18:95 19:X1842',
  I: '1:X1 2:92 3:X3 4:96 5:X10 6:X13 7:X2 8:X1 9:X13 10:X60 11:X1 12:X1 13:X30 14:X13 15:95 16:913 17:913 18:913 19:913 20:95 21:X1792',
  K: '1:X1 2:92 3:X3 4:96 5:X10 6:X13 7:X30 8:X13 9:98 10:910 11:X1 12:X10 13:X30 14:X13 15:98 16:910 17:X1 18:X10 19:X30 20:X13 21:98 22:910 23:X1 24:X10 25:X30 26:X13 27:98 28:910 29:X1 30:X10 31:X30 32:X13 33:98 34:910 35:X1 36:X10 37:X30 38:X13 39:98 40:910 41:X1 42:X10 43:92 44:X1541',
  M: '1:X1 2:92 3:X3 4:96 5:98 6:X10 7:X20 8:X4 9:X4 10:X10 11:X40 12:X13 13:91 14:X30 15:X10 16:X40 17:X1 18:95 19:911 20:X1 21:X1 22:X13 23:91 24:91 25:91'
  };
  const LAY = {};
  for (const [r, s] of Object.entries(LAYOUT)) LAY[r] = s.split(' ').map(t => { const [no, f] = t.split(':'); return { no: (r === 'M' ? '' : r) + no, t: f[0], len: +f.slice(1) }; });
  function encRec(r, v, len, bad) {
    const W = root.WHT_FILE, out = [];
    for (const f of LAY[r]) {
      const val = v[f.no];
      if (f.t === 'X') {
        const b = W.encode(val == null ? '' : String(val), bad), o = [];
        for (let i = 0; i < b.length;) { const w = b[i] >= 0x80 ? 2 : 1; if (o.length + w > f.len) break; for (let k = 0; k < w; k++) o.push(b[i + k]); i += w; }
        while (o.length < f.len) o.push(0x20);
        out.push(...o);
      } else {
        const n = Math.round(Math.abs(+val || 0)), s = String(n);
        if (s.length > f.len) throw new Error(`num_overflow ${f.no} ${n}`);
        out.push(...[...s.padStart(f.len, '0')].map(c => c.charCodeAt(0)));
      }
    }
    if (out.length !== len) throw new Error(`record_len ${r} ${out.length}/${len}`);
    return out;
  }
  const d8 = s => String(s || '').replace(/\D/g, '').slice(0, 8);
  const digits = s => String(s || '').replace(/\D/g, '');
  const rrnBirth = rrn => { const r = digits(rrn); if (r.length !== 13) return ''; const g = +r[6]; const c = [1, 2, 5, 6].includes(g) ? 1900 : [3, 4, 7, 8].includes(g) ? 2000 : [9, 0].includes(g) ? 1800 : 0; return c ? `${c + +r.slice(0, 2)}-${r.slice(2, 4)}-${r.slice(4, 6)}` : ''; };
  const rrnOk = rrn => { const r = digits(rrn); if (r.length !== 13) return false; const w = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5]; const s = w.reduce((a, k, i) => a + k * +r[i], 0); const ch = (11 - (s % 11)) % 10; return ch === +r[12] || ['5', '6', '7', '8'].includes(r[6]); };

  /* info: { bizno, office 세무서 3자리, hometaxId, name 상호, ceo 대표자, ceoRrn 대표자 주민번호(B8, 저장 안 함), dept, staff, tel, kind '3' 개인 | '2' 법인 }
     list: [{ x(calc 입력), r(calc 결과), rrn { self, fam: [..], gifts: [..], births: [..], rents: [..lessorId], loans: [..] } }]
     opt: { today 'YYYY-MM-DD', year } */
  function build(info, list, opt) {
    const bad = [], errs = [];
    const Y = +opt.year || Y0, today = d8(opt.today);
    const bizno = digits(info.bizno), office = digits(info.office), hid = String(info.hometaxId || '').trim();
    if (bizno.length !== 10) errs.push('사업자등록번호 10자리를 넣어 주세요.');
    if (office.length !== 3) errs.push('관할 세무서 코드 3자리를 넣어 주세요.');
    if (!hid || !/^[\x21-\x7e]{1,20}$/.test(hid)) errs.push('홈택스 아이디(영문 · 숫자 20자까지)를 넣어 주세요.');
    if (!String(info.name || '').trim()) errs.push('상호(학원 이름)를 넣어 주세요.');
    if (!String(info.ceo || '').trim()) errs.push('대표자 이름을 넣어 주세요.');
    for (const [k, t] of [['dept', '담당 부서를'], ['staff', '담당자 이름을'], ['tel', '담당자 전화를']]) if (!String(info[k] || '').trim()) errs.push(`${t} 넣어 주세요.`);
    if (digits(info.ceoRrn).length !== 13) errs.push('대표자 주민등록번호 13자리를 넣어 주세요(B 레코드 · 저장 안 함).');
    if (!list.length) errs.push('연말정산할 근로 강사가 없어요.');
    const people = list.map(({ x, r, rrn }, i) => {
      const nm = (x.emp || {}).name || `강사 ${i + 1}`;
      const self = digits((rrn || {}).self);
      if (self.length !== 13 || !rrnOk(self)) errs.push(`${nm}: 주민등록번호를 확인해 주세요.`);
      r.fam.forEach((p, k) => { if (k === 0) return; const v = digits(((rrn || {}).fam || [])[k]); if (v.length !== 13) errs.push(`${nm}의 ${p.name || REL[p.rel]}: 주민등록번호 13자리를 넣어 주세요.`); else if (p.birth && rrnBirth(v) && rrnBirth(v) !== p.birth) errs.push(`${nm}의 ${p.name || REL[p.rel]}: 주민번호 생년월일(${rrnBirth(v)})이 적어 둔 생년월일(${p.birth})과 달라요.`); });
      if (self && r.fam[0].birth && rrnBirth(self) && rrnBirth(self) !== r.fam[0].birth) errs.push(`${nm}: 주민번호 생년월일이 적어 둔 생년월일과 달라요.`);
      r.err.forEach(m => errs.push(`${nm}: ${m}`));
      return { x, r, rrn: rrn || {}, nm, self };
    });
    if (errs.length) return { errs };
    const L = [], hdr = (rec, seq, ssn) => ({ [rec + '1']: rec, [rec + '2']: 20, [rec + '3']: office, [rec + '4']: seq, [rec + '5']: bizno, [rec + '6']: ssn });
    L.push(encRec('A', { A1: 'A', A2: 20, A3: office, A4: today, A5: info.kind || '3', A6: '', A7: hid, A8: '9000', A9: bizno, A10: info.name, A11: info.dept, A12: info.staff, A13: info.tel, A14: String(Y), A15: 1, A16: 101 }, 2010, bad));
    const tot = k => sum(people, p => p.r.C[k] || 0);
    L.push(encRec('B', { B1: 'B', B2: 20, B3: office, B4: 1, B5: bizno, B6: info.name, B7: info.ceo, B8: digits(info.ceoRrn), B9: String(Y), B10: people.length, B11: sum(people, p => p.r.D.length),
      B12: tot('C76'), B13: tot('C152ⓐ'), B14: tot('C152ⓑ'), B15: tot('C152ⓒ'), B16: tot('C152ⓐ') + tot('C152ⓑ') + tot('C152ⓒ'), B17: 1 }, 2010, bad));
    const medRows = [];
    people.forEach((P, i) => {
      const { x, r, rrn, self } = P, e = x.emp || {}, C = r.C, seq = i + 1;
      const v = { ...C, C1: 'C', C2: 20, C3: office, C4: seq, C5: bizno, C6: r.D.length, C7: 1, C8: '', C9: 2, C10: '2', C11: String(e.name || '').replace(/\s+/g, ''), C12: e.foreign ? 9 : 1, C13: self, C14: '',
        C15: String(e.head || '1'), C16: String(e.settle || '1'), C17: '2', C18: '', C19: e.religious ? '1' : '2', C20: bizno, C21: info.name, C22: d8(e.start || `${Y}0101`), C23: d8(e.settle === '2' ? e.end : `${Y}1231`),
        C24: C.C74 ? d8(e.reliefFrom || e.start || `${Y}0101`) : 0, C25: C.C74 ? d8(e.reliefTo || e.end || `${Y}1231`) : 0, C157: '' };
      L.push(encRec('C', v, 2010, bad));
      r.D.forEach((d, k) => L.push(encRec('D', { ...d, D1: 'D', D2: 20, D3: office, D4: seq, D5: bizno, D6: self, D7: d.religious ? '1' : '2', D8: d.union ? '1' : '2', D9: d.name, D10: d.bizNo, D11: d8(d.start), D12: d8(d.end),
        D13: d.D63 ? d8(d.reliefFrom || d.start) : 0, D14: d.D63 ? d8(d.reliefTo || d.end) : 0, D65: k + 1, D66: '' }, 2010, bad)));
      // E: 3명씩
      const fam = r.fam, eChunks = [];
      for (let k = 0; k < fam.length; k += 3) eChunks.push(fam.slice(k, k + 3));
      const giftBy = (k, nts) => sum((x.gifts || []).filter(g => (+g.who || 0) === k && !!g.nts === nts), g => n0(g.amt));
      eChunks.forEach((ch, ci) => {
        const ev = { ...hdr('E', seq, self), E5: bizno, E6: self, E172: ci + 1, E173: '' };
        ch.forEach((p, j) => {
          const k = ci * 3 + j, b = 7 + 55 * j, F = o => 'E' + (b + o), m = p.medE || {};
          const ssn = k === 0 ? self : digits((rrn.fam || [])[k]);
          Object.assign(ev, {
            [F(0)]: p.rel, [F(1)]: p.foreign ? '9' : '1', [F(2)]: String(p.name || '').replace(/\s+/g, ''), [F(3)]: ssn, [F(4)]: p.basic ? '1' : '', [F(5)]: p.disabled || '',
            [F(6)]: k === 0 && C.C84 ? '1' : '', [F(7)]: p.senior ? '1' : '', [F(8)]: k === 0 && C.C85 ? '1' : '', [F(9)]: p.adopt ? '1' : '', [F(10)]: p.childOk ? '1' : '',
            [F(11)]: n0(p.nts.edu) + n0(p.etc.edu) > 0 ? String(p.eduKind || (k === 0 ? '1' : '3')) : '', [F(12)]: k === 0 && p.marriage ? '1' : '', [F(13)]: '',
            [F(14)]: n0(p.nts.hi), [F(15)]: n0(p.nts.ei), [F(16)]: n0(p.nts.ins), [F(17)]: n0(p.nts.insDis), [F(18)]: m.ntsGen || 0, [F(19)]: m.ntsPre || 0, [F(20)]: m.ntsInf || 0, [F(21)]: m.ntsSp || 0, [F(22)]: m.ntsRefund || 0,
            [F(23)]: n0(p.nts.edu), [F(24)]: n0(p.nts.eduDis), [F(25)]: n0(p.nts.card), [F(26)]: n0(p.nts.debit), [F(27)]: n0(p.nts.cash), [F(28)]: n0(p.nts.culture), [F(29)]: n0(p.nts.market), [F(30)]: n0(p.nts.transit), [F(31)]: giftBy(k, true),
            [F(32)]: 0, [F(33)]: 0, [F(34)]: 0,
            [F(35)]: n0(p.etc.hi), [F(36)]: n0(p.etc.ei), [F(37)]: n0(p.etc.ins), [F(38)]: n0(p.etc.insDis), [F(39)]: m.etcGen || 0, [F(40)]: m.etcPre || 0, [F(41)]: m.etcInf || 0, [F(42)]: m.etcSp || 0,
            [F(43)]: (m.etcRefund || 0) < 0 ? 1 : 0, [F(43) + '#']: Math.abs(m.etcRefund || 0),
            [F(44)]: n0(p.etc.edu), [F(45)]: n0(p.etc.eduDis), [F(46)]: n0(p.etc.card), [F(47)]: n0(p.etc.debit), [F(48)]: n0(p.etc.culture), [F(49)]: n0(p.etc.market), [F(50)]: n0(p.etc.transit), [F(51)]: giftBy(k, false),
            [F(52)]: 0, [F(53)]: 0, [F(54)]: 0 });
          // 의료비 지급명세서 줄: 간소화(대상자별 · 미숙아 · 난임 따로) + 그 밖(지급처별)
          const own = p.rel === '0' || medSpecialPerson(p, Y) ? 1 : 2;
          const nts = [['', n0(p.nts.med)], ['pre', n0(p.nts.medPre)], ['inf', n0(p.nts.medInf)]];
          nts.forEach(([kd, a]) => { if (a > 0) medRows.push({ P, p, ssn, biz: '', org: '', proof: '1', cnt: 0, amt: a, kd, own }); });
          p.medPay.forEach(mp => { if (n0(mp.amt) > 0) medRows.push({ P, p, ssn, biz: digits(mp.biz), org: mp.name, proof: String(mp.proof || '3'), cnt: max(1, n0(mp.cnt)), amt: n0(mp.amt), kd: mp.kind === 'gen' ? '' : mp.kind, own }); });
        });
        L.push(encRec('E', ev, 2010, bad));
      });
      // F: 15개씩
      const sv = r.saves.filter(s => n0(s.paid) > 0);
      for (let k = 0; k < sv.length; k += 15) {
        const fv = { ...hdr('F', seq, self), F157: k / 15 + 1, F158: '' };
        sv.slice(k, k + 15).forEach((s, j) => { const b = 7 + 10 * j, F = o => 'F' + (b + o); Object.assign(fv, { [F(0)]: s.kind, [F(1)]: s.kind === '61' && !s.bank ? 'ZZZ' : s.bank, [F(2)]: s.bankName || '', [F(3)]: digits(s.acct) || (s.kind === '61' ? 'ZZZZZZ' : ''), [F(4)]: n0(s.paid), [F(5)]: s.kind === '61' ? 0 : n0(s.ded), [F(6)]: s.kind === '61' ? n0(s.year) : 0, [F(7)]: s.kind === '61' ? String(s.inv || '1') : '', [F(8)]: ['81', '82'].includes(s.kind) ? d8(s.join) : 0, [F(9)]: ['81', '82'].includes(s.kind) ? n0(s.months) : 0 }); });
        L.push(encRec('F', fv, 2010, bad));
      }
      // G: 월세 · 금전소비대차 · 임대차 각 3개씩
      const rents = r.rents, loans = r.loans;
      for (let k = 0; k < max(rents.length, loans.length); k += 3) {
        const gv = { ...hdr('G', seq, self), G7: (x.house || {}).noHouse === false ? '02' : '01', G86: k / 3 + 1, G87: '' };
        for (let j = 0; j < 3; j++) {
          const b = 8 + 26 * j, F = o => 'G' + (b + o), rt = rents[k + j], ln = loans[k + j];
          if (rt) Object.assign(gv, { [F(0)]: rt.lessor, [F(1)]: digits((rrn.rents || [])[k + j] || rt.lessorId), [F(2)]: String(rt.type || '5'), [F(3)]: Math.round((+rt.area || 0) * 100), [F(4)]: rt.addr, [F(5)]: d8(rt.from), [F(6)]: d8(rt.to), [F(7)]: n0(rt.amount), [F(8)]: n0(rt.credit) });
          if (ln) Object.assign(gv, { [F(9)]: ln.lender, [F(10)]: digits((rrn.loans || [])[k + j] || ln.lenderId), [F(11)]: d8(ln.from), [F(12)]: d8(ln.to), [F(13)]: Math.round((+ln.rate || 0) * 100), [F(14)]: n0(ln.total), [F(15)]: n0(ln.principal), [F(16)]: n0(ln.interest), [F(17)]: n0(ln.ded),
            [F(18)]: ln.lessor, [F(19)]: digits((rrn.lessors || [])[k + j] || ln.lessorId), [F(20)]: String(ln.type || '5'), [F(21)]: Math.round((+ln.area || 0) * 100), [F(22)]: ln.addr, [F(23)]: d8(ln.rfrom), [F(24)]: d8(ln.rto), [F(25)]: n0(ln.deposit) });
        }
        L.push(encRec('G', gv, 2010, bad));
      }
      // H: 기부금 조정명세
      r.gifts.forEach((g, k) => L.push(encRec('H', { ...hdr('H', seq, self), H7: e.foreign ? 9 : 1, H8: String(e.name || '').replace(/\s+/g, ''), H9: g.kind, H10: g.year, H11: g.total, H12: g.before, H13: g.avail, H14: 0, H15: g.used, H16: g.gone, H17: g.carry, H18: k + 1, H19: '' }, 2010, bad)));
      // I: 해당 연도 기부명세
      (x.gifts || []).filter(g => n0(g.amt) > 0).forEach((g, k) => {
        const who = +g.who || 0, p = r.fam[who] || r.fam[0];
        const relI = { 0: '1', 3: '2', 4: '3', 5: '3', 8: '3', 1: '4', 2: '4', 6: '5' }[p.rel] || '6';
        L.push(encRec('I', { ...hdr('I', seq, self), I7: String(g.kind), I8: String(g.form || '1'), I9: digits(g.biz), I10: g.org, I11: relI, I12: p.foreign ? '9' : '1', I13: String(p.name || '').replace(/\s+/g, ''), I14: who === 0 ? self : digits((rrn.fam || [])[who]),
          I15: max(1, n0(g.cnt)), I16: n0(g.amt), I17: n0(g.amt) - n0(g.incentive), I18: n0(g.incentive), I19: 0, I20: k + 1, I21: '' }, 2010, bad));
      });
      // K: 출산지원금 6명씩
      const bs = (x.births || []).filter(b => n0(b.amt) > 0);
      for (let k = 0; k < bs.length; k += 6) {
        const kv = { ...hdr('K', seq, self), K43: k / 6 + 1, K44: '' };
        bs.slice(k, k + 6).forEach((b, j) => { const B = o => 'K' + (7 + 6 * j + o); Object.assign(kv, { [B(0)]: b.child, [B(1)]: digits((rrn.births || [])[k + j]), [B(2)]: d8(b.date), [B(3)]: n0(b.amt), [B(4)]: String(b.round || '1'), [B(5)]: digits(b.biz) || bizno }); });
        L.push(encRec('K', kv, 2010, bad));
      }
    });
    const pack = (rows, len) => { const bytes = new Uint8Array(rows.length * (len + 2)); let o = 0; for (const l of rows) { bytes.set(l, o); o += l.length; bytes[o++] = 13; bytes[o++] = 10; } return bytes; };
    const files = [{ name: `C${bizno.slice(0, 7)}.${bizno.slice(7)}`, bytes: pack(L, 2010), what: '근로소득 지급명세서' }];
    if (medRows.length) {
      const ML = medRows.map((m, k) => encRec('M', { 1: 'A', 2: 26, 3: office, 4: k + 1, 5: today, 6: bizno, 7: hid, 8: '9000', 9: String(Y), 10: bizno, 11: info.name, 12: m.P.self, 13: (m.P.x.emp || {}).foreign ? 9 : 1, 14: String((m.P.x.emp || {}).name || '').replace(/\s+/g, ''),
        15: m.biz, 16: m.org, 17: m.proof, 18: m.cnt, 19: m.amt, 20: m.kd === 'pre' ? '1' : '', 21: m.kd === 'inf' ? '1' : '', 22: m.ssn, 23: m.p.foreign ? 9 : 1, 24: m.own, 25: 1 }, 237, bad));
      files.push({ name: `CA${bizno.slice(0, 7)}.${bizno.slice(7)}`, bytes: pack(ML, 237), what: '의료비 지급명세서' });
    }
    return { files, bad, people: people.length, records: L.length, medRecords: medRows.length };
  }

  root.YEAREND = { calc, BANKS, build, wageDeduct, incomeTax, wageCredit, NONTAX, RELIEF, REL, SAVE_KIND, GIFT_KIND, EDU_KIND, MED_PROOF, MORT, rrnBirth, rrnOk, ageBasicOk, LAY, YEAR: Y0 };
})(typeof window !== 'undefined' ? window : globalThis);
