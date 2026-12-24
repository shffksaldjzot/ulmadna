// ──────────────────────────────────────────────
// 행동 측정 결과 읽기(2026-12-23) — GA4 에서 표 3개를 뽑아 화면에 찍는다(읽기 전용).
//
//   node scripts/behavior-report.mjs            (최근 7일)
//   node scripts/behavior-report.mjs 28         (최근 28일)
//   node scripts/behavior-report.mjs 28 --with-bots  (봇 지문을 빼지 않은 원래 숫자)
//   2026-12-25: 기본은 봇 지문 제외 — 정의는 blog_pipeline/src/ga-bot-fingerprints.json 한 곳(ga.mjs 가 읽음)
//
// 표 1) 글별 "가장 오래 머문 구역" 상위        — 이벤트 section_dwell(page_type=blog)
// 표 2) 홈 견적 계산기 "많이 켜고 끈 항목" 상위 — 이벤트 calc_adjust(process=home)
// 표 3) 계산기로 넘어간 클릭 수               — next_step_click(place=calc_guide) · calc_card_click · 블로그 → 계산기 이동
//
// GA 인증은 blog_pipeline/src/ga.mjs(서비스 계정, 읽기 전용)를 빌려 쓴다. 키 내용은 찍지 않는다.
// GA 에 맞춤 측정기준이 등록돼 있지 않은 값은 비워 두고, 맨 아래에 "등록이 필요한 이름"을 알려 준다.
// (place·slug 는 이미 등록돼 있어 바로 읽힌다. 등록은 등록한 날부터 쌓인 값만 보인다)
// ──────────────────────────────────────────────
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// 기본 위치: 저장소 옆 blog_pipeline (다른 곳이면 GA_HELPER 환경변수로 경로를 준다)
const helper = process.env.GA_HELPER || path.resolve(here, '..', '..', 'blog_pipeline', 'src', 'ga.mjs');
const { getAccessToken, gaRunReport, GA_PROPERTY_ID, setBotExclusion, botExclusionLine } = await import(pathToFileURL(helper).href);

const WITH_BOTS = process.argv.includes('--with-bots');
// 예전 ga.mjs(봇 제외 기능이 없을 때)에서도 돌아가게, 있을 때만 부른다
if (typeof setBotExclusion === 'function') setBotExclusion(!WITH_BOTS);
const days = Number(process.argv.slice(2).find((a) => !a.startsWith('--'))) || 7;
const range = [{ startDate: `${days}daysAgo`, endDate: 'today' }];
const tok = await getAccessToken();

// 등록된 맞춤 측정기준·측정항목
const meta = await (await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${GA_PROPERTY_ID}/metadata`, { headers: { Authorization: `Bearer ${tok}` } })).json();
const dims = new Set((meta.dimensions || []).filter((d) => d.customDefinition).map((d) => d.apiName.replace('customEvent:', '')));
const mets = new Set((meta.metrics || []).filter((d) => d.customDefinition).map((d) => d.apiName.replace('customEvent:', '')));

/** 이 리포트가 읽으려는 값(측정기준 / 측정항목) */
const WANT_DIMS = ['place', 'slug', 'page_type', 'sec_title', 'sec_kind', 'dwell_band', 'kind', 'adj_value', 'on', 'process', 'target', 'to', 'from'];
const WANT_METS = ['dwell_sec'];
const has = (d) => dims.has(d);

const evFilter = (name, extra = []) => ({
  andGroup: {
    expressions: [
      { filter: { fieldName: 'eventName', stringFilter: { value: name } } },
      ...extra,
    ],
  },
});
const eq = (field, value) => ({ filter: { fieldName: field, stringFilter: { value } } });

async function report({ dimensions, metrics, filter, limit = 1000 }) {
  try {
    const d = await gaRunReport(tok, {
      dateRanges: range,
      dimensions: dimensions.map((name) => ({ name })),
      metrics: metrics.map((name) => ({ name })),
      dimensionFilter: filter,
      limit,
    });
    return (d.rows || []).map((r) => [...r.dimensionValues.map((v) => v.value), ...r.metricValues.map((v) => Number(v.value))]);
  } catch (e) {
    console.log(`  (읽기 실패: ${e.message.slice(0, 120)})`);
    return [];
  }
}

const pad = (s, n) => {
  const t = String(s);
  // 한글은 두 칸으로 센다(표 줄 맞춤)
  const w = [...t].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? 2 : 1), 0);
  return t + ' '.repeat(Math.max(0, n - w));
};
const table = (head, rows) => {
  if (!rows.length) return console.log('  (아직 쌓인 값 없음)');
  const widths = head.map((h, i) => Math.min(48, Math.max(pad(h, 0).length, ...rows.map((r) => [...String(r[i])].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? 2 : 1), 0)))));
  console.log('  ' + head.map((h, i) => pad(h, widths[i])).join(' │ '));
  console.log('  ' + widths.map((w) => '─'.repeat(w)).join('─┼─'));
  for (const r of rows) console.log('  ' + r.map((c, i) => pad(String(c).slice(0, 40), widths[i])).join(' │ '));
};

console.log(typeof botExclusionLine === 'function' ? botExclusionLine() : '봇 지문 제외 안 함(ga.mjs 에 기능 없음)');
console.log(`\n얼마드나 행동 측정 — 최근 ${days}일\n`);

// ── 표 1) 글별 가장 오래 머문 구역 ──
console.log('■ 1. 글별 가장 오래 머문 구역(5초 이상 머문 횟수 · 초 합)');
{
  const d = ['customEvent:slug', 'customEvent:place'];
  if (has('sec_title')) d.push('customEvent:sec_title');
  if (has('sec_kind')) d.push('customEvent:sec_kind');
  const m = ['eventCount'];
  if (mets.has('dwell_sec')) m.push('customEvent:dwell_sec');
  const f = has('page_type') ? evFilter('section_dwell', [eq('customEvent:page_type', 'blog')]) : evFilter('section_dwell', [{ filter: { fieldName: 'pagePath', stringFilter: { matchType: 'BEGINS_WITH', value: '/blog/' } } }]);
  const rows = await report({ dimensions: d, metrics: m, filter: f, limit: 5000 });
  const score = (r) => (mets.has('dwell_sec') ? r[r.length - 1] : r[d.length]);
  // 글마다 상위 3구역, 글은 전체 머문 양 순
  const bySlug = new Map();
  for (const r of rows) (bySlug.get(r[0]) ?? bySlug.set(r[0], []).get(r[0])).push(r);
  const posts = [...bySlug.entries()].map(([s, rs]) => [s, rs, rs.reduce((a, r) => a + score(r), 0)]).sort((a, b) => b[2] - a[2]).slice(0, 15);
  const out = [];
  for (const [s, rs] of posts) {
    for (const r of rs.sort((a, b) => score(b) - score(a)).slice(0, 3)) {
      out.push([s.slice(0, 36), r[1], has('sec_title') ? r[2] : '-', has('sec_kind') ? r[d.indexOf('customEvent:sec_kind')] : '-', r[d.length], mets.has('dwell_sec') ? r[r.length - 1] : '-']);
    }
  }
  table(['글', '구역', '구역 제목', '본 것', '횟수', '초 합'], out);
}

// ── 표 2) 홈 계산기 많이 켜고 끈 항목 ──
console.log('\n■ 2. 홈 견적 계산기 많이 만진 항목(한 사람이 한 페이지뷰에 한 번으로 셈)');
{
  const rows = await report({
    dimensions: ['customEvent:place'],
    metrics: ['eventCount', 'totalUsers'],
    filter: evFilter('calc_adjust', [eq('pagePath', '/')]),
  });
  table(['항목(종류:묶음.세부)', '횟수', '사람'], rows.sort((a, b) => b[1] - a[1]).slice(0, 30));
  const st = await report({ dimensions: ['eventName'], metrics: ['eventCount', 'totalUsers'], filter: { andGroup: { expressions: [eq('pagePath', '/'), { filter: { fieldName: 'eventName', inListFilter: { values: ['calc_start', 'calc_result_view', 'calc_adjust', 'calc_cta_click'] } } }] } } });
  console.log('');
  table(['홈 이벤트', '횟수', '사람'], st);
  console.log('\n  홈 계산기 묶음별 머문 시간(section_dwell, slug=home)');
  const dw = await report({ dimensions: ['customEvent:place'], metrics: mets.has('dwell_sec') ? ['eventCount', 'customEvent:dwell_sec'] : ['eventCount'], filter: evFilter('section_dwell', [eq('customEvent:slug', 'home')]) });
  table(['묶음', '5초 이상 횟수', mets.has('dwell_sec') ? '초 합' : '-'], dw.sort((a, b) => (b[2] ?? b[1]) - (a[2] ?? a[1])).map((r) => (r.length === 2 ? [...r, '-'] : r)));
}

// ── 표 3) 계산기로 넘어간 클릭 ──
console.log('\n■ 3. 계산기로 넘어간 클릭');
{
  console.log('  글 안 계산기 길잡이 상자(next_step_click place=calc_guide)');
  const g = await report({ dimensions: ['customEvent:slug'], metrics: ['eventCount', 'totalUsers'], filter: evFilter('next_step_click', [eq('customEvent:place', 'calc_guide')]) });
  table(['글', '클릭', '사람'], g.sort((a, b) => b[1] - a[1]).slice(0, 30));
  console.log(`  합계 ${g.reduce((a, r) => a + r[1], 0)}회`);

  console.log('\n  계산기 카드(calc_card_click) — 홈·계산기 목록에서 어느 계산기를 눌렀나');
  const c = await report({ dimensions: ['customEvent:place'], metrics: ['eventCount', 'totalUsers'], filter: evFilter('calc_card_click') });
  table(['자리:계산기', '클릭', '사람'], c.sort((a, b) => b[1] - a[1]));

  console.log('\n  블로그 글 → 계산기 페이지 이동(페이지 조회 기준, 길잡이 상자 외 링크 포함)');
  const f = await report({
    dimensions: ['pagePath'],
    metrics: ['screenPageViews'],
    filter: {
      andGroup: {
        expressions: [
          { filter: { fieldName: 'pageReferrer', stringFilter: { matchType: 'CONTAINS', value: 'ulmadna.com/blog/' } } },
          { orGroup: { expressions: [eq('pagePath', '/'), { filter: { fieldName: 'pagePath', stringFilter: { matchType: 'BEGINS_WITH', value: '/calc' } } }, { filter: { fieldName: 'pagePath', stringFilter: { matchType: 'BEGINS_WITH', value: '/sise' } } }] } },
        ],
      },
    },
  });
  table(['간 곳', '조회'], f.sort((a, b) => b[1] - a[1]));
}

// ── 등록이 필요한 이름 ──
const needD = WANT_DIMS.filter((d) => !dims.has(d));
const needM = WANT_METS.filter((m) => !mets.has(m));
if (needD.length || needM.length) {
  console.log('\n※ GA 관리 → 맞춤 정의에 등록하면 더 자세히 읽히는 값');
  if (needD.length) console.log('  맞춤 측정기준(범위: 이벤트): ' + needD.join(', '));
  if (needM.length) console.log('  맞춤 측정항목(범위: 이벤트, 단위: 초/표준): ' + needM.join(', '));
}
console.log('');
