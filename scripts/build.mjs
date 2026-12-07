// 배포용 dist/ 폴더를 만들어요.
// 1) 화면 파일을 그대로 복사  2) supabase-js 브라우저 파일 복사
// 3) Vercel 환경변수로 assets/env.js 생성 — 키는 코드에 쓰지 않고 여기서만 넣어요.
// 4) 분야 페이지 · robots.txt · sitemap.xml
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const out = 'dist';
rmSync(out, { recursive: true, force: true });
mkdirSync(out);

for (const f of ['index.html', 'app.html', 'login.html', 'service.html', 'pay.html', 'sw.js', 'manifest.webmanifest']) cpSync(f, `${out}/${f}`);
cpSync('assets', `${out}/assets`, { recursive: true });

mkdirSync(`${out}/assets/vendor`, { recursive: true });
cpSync('node_modules/@supabase/supabase-js/dist/umd/supabase.js', `${out}/assets/vendor/supabase.js`);
// 입구 출석 화면 QR 그리기 (qrcode-generator, MIT)
cpSync('node_modules/qrcode-generator/dist/qrcode.js', `${out}/assets/vendor/qrcode.js`);
// 넘버스(.numbers) 읽기 · 쓰기 — SheetJS 0.20.3 (Apache-2.0, npm @e965/xlsx). 넘버스 파일을 고를 때만 불러와요
cpSync('node_modules/@e965/xlsx/dist/xlsx.full.min.js', `${out}/assets/vendor/xlsx.full.min.js`);
cpSync('node_modules/@e965/xlsx/dist/xlsx.zahl.js', `${out}/assets/vendor/xlsx.zahl.js`);
// 원천세 홈택스 변환신고 파일의 한글 코드(KS X 1001 완성형 = EUC-KR) 표: 0xA1A1부터 94×94 칸 순서의 글자(없는 칸은 \0). whtfile.js가 써요
{
  const dec = new TextDecoder('euc-kr'); let t = '';
  for (let a = 0xA1; a <= 0xFE; a++) for (let b = 0xA1; b <= 0xFE; b++) { const c = dec.decode(Uint8Array.from([a, b])); t += c.length === 1 && c !== '\ufffd' ? c : '\0'; }
  if (t.length !== 8836 || t[1410] !== '가') throw new Error('euc-kr 표를 만들지 못했어요');
  writeFileSync(`${out}/assets/vendor/euckr.js`, `window.EUCKR=${JSON.stringify(t)};\n`);
}
// 사진 무료로 읽기 — Tesseract.js 7 (Apache-2.0) + 한글 · 영어 글자 파일(best_int). LSTM 읽기 프로그램 3가지(기기에 맞는 것 하나만 받아요). 사진을 고를 때만 불러와요
mkdirSync(`${out}/assets/vendor/tess/lang`, { recursive: true });
for (const f of ['tesseract.min.js', 'worker.min.js']) cpSync(`node_modules/tesseract.js/dist/${f}`, `${out}/assets/vendor/tess/${f}`);
for (const f of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js']) cpSync(`node_modules/tesseract.js-core/${f}`, `${out}/assets/vendor/tess/${f}`);
for (const l of ['kor', 'eng']) cpSync(`node_modules/@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`, `${out}/assets/vendor/tess/lang/${l}.traineddata.gz`);

// 4) 검색 노출: 분야마다 제목 · 설명이 들어간 페이지(/area/admin → area/admin.html, /jobs → jobs.html, vercel.json이 이어 줘요) + robots.txt · sitemap.xml
const SITE = 'https://academysupportcenter.vercel.app';
const { SITE_AREAS } = runInNewContext(readFileSync('assets/areas.js', 'utf8') + ';({ SITE_AREAS })', {});
const strip = s => String(s).replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/"/g, '&quot;');
const home = readFileSync('index.html', 'utf8');
const homeTitle = home.match(/<title>(.*?)<\/title>/)[1], homeDesc = home.match(/<meta name="description" content="(.*?)">/)[1];
mkdirSync(`${out}/area`);
const pageOf = (title, desc, url) => home.split(`<title>${homeTitle}</title>`).join(`<title>${title}</title>`)
    .split(`content="${homeTitle}"`).join(`content="${title}"`)
    .split(`content="${homeDesc}"`).join(`content="${desc}"`)
    .replace(`<meta property="og:url" content="${SITE}/">`, `<meta property="og:url" content="${url}">`)
    .replace(`<link rel="canonical" href="${SITE}/">`, `<link rel="canonical" href="${url}">`);
for (const a of SITE_AREAS) writeFileSync(`${out}/area/${a.id}.html`, pageOf(`${a.name} | 학원지원센터`, `${strip(a.title)} — ${strip(a.lede)}`, `${SITE}/area/${a.id}`));
// 강사로 일하고 싶은 분: /jobs (가입한 학원의 채용 공고 · 학원 소개)
writeFileSync(`${out}/jobs.html`, pageOf('강사 채용 | 학원지원센터', '학원지원센터에 가입한 학원들의 강사 채용 공고와 학원 소개. 지역 · 분야 · 근무 형태 · 경력으로 찾고, 이력서를 한 번 써 두면 바로 지원해요.', `${SITE}/jobs`));
writeFileSync(`${out}/robots.txt`, `User-agent: *\nAllow: /\nDisallow: /app\nDisallow: /app.html\nDisallow: /demo/\n\nSitemap: ${SITE}/sitemap.xml\n`);
const today = new Date().toISOString().slice(0, 10);
writeFileSync(`${out}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['/', '/jobs', ...SITE_AREAS.map(a => `/area/${a.id}`)].map(p => `  <url><loc>${SITE}${p}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`);

const env = {
  SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  SUPABASE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '',
  // 전문 앱: 앱이 나오면 Vercel 환경변수에 주소 · 이름을 넣어요 (비어 있으면 "준비 중")
  PRO_APP_URL: process.env.NEXT_PUBLIC_PRO_APP_URL || '',
  PRO_APP_NAME: process.env.NEXT_PUBLIC_PRO_APP_NAME || '',
  // 토스페이먼츠 클라이언트 키(공개 키). 비면 문서의 공개 테스트 키로 테스트 결제만 돼요
  TOSS_CLIENT_KEY: process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY || ''
};
if (!env.SUPABASE_URL || !env.SUPABASE_KEY) {
  console.warn('[build] Supabase 환경변수가 없어요. 로그인·신청 저장 없이 데모로만 동작해요.');
}
writeFileSync(`${out}/assets/env.js`, `// 빌드할 때 자동으로 만들어지는 파일이에요. 직접 고치지 마세요.\nwindow.ENV = ${JSON.stringify(env)};\n`);
console.log('[build] dist/ 준비 완료');
