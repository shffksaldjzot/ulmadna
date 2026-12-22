/**
 * 인테리어 시세 — 자료 읽기와 계산 도우미
 *
 * 자료 파일(src/data/sise/sise.json)은 scripts/sise/build_sise.py 가 실제 견적서 판독 자료에서 만든다.
 * 사람이 손으로 고치지 않는다(고치려면 생성기를 고치고 다시 만든다).
 * 페이지는 이 파일만 읽는다 — 운영 DB를 읽거나 쓰지 않는다.
 *
 * 작성: 2026년 12월 22일
 */
import raw from '@/data/sise/sise.json';

/** 평형대 한 칸의 통계(금액은 만원, 부가세 별도) */
export interface SiseBand {
  band: string;
  label: string;
  /** 30건 미만이면 true — 화면에 "건수 적음"으로 표시 */
  thin: boolean;
  /** 이 칸의 시세 페이지 주소 조각(없으면 페이지를 만들지 않은 칸) */
  slug: string | null;
  n: number;
  median: number;
  p25: number;
  p75: number;
  p10: number;
  p90: number;
}

export interface SiseFactor {
  label: string;
  groups: { label: string; n: number; median: number; thin: boolean }[];
}

export interface SiseCase {
  band: string;
  /** 분기까지만(예: "2026년 3분기") */
  when: string;
  /** 10만원 단위로 반올림한 만원 */
  amount: number;
  lines: { label: string; amount: number }[];
}

export interface SisePage {
  slug: string;
  item: string;
  itemLabel: string;
  band: string;
  bandLabel: string;
  h1: string;
  keyword: string;
  /** 이 금액이 무엇을 센 것인지 한 줄 */
  unit: string;
  pyMedian: number;
  pyRange: [number, number];
  /** 견적 절반이 들어 있는 평형 구간(하위 25% ~ 상위 25%) */
  pyMid: [number, number];
  n: number;
  median: number;
  p25: number;
  p75: number;
  p10: number;
  p90: number;
  /** 견적 금액 목록(만원, 10만원 단위 반올림, 오름차순) — 분포 그림과 "내 견적 넣어 보기"가 쓴다 */
  values: number[];
  bands: SiseBand[];
  includes: { label: string; rate: number; n: number }[];
  factors: SiseFactor[];
  cases: SiseCase[];
  /** 금액대별 실제 건수(막대 6~8칸). lo=null 은 "hi 미만", hi=null 은 "lo 이상" */
  hist: { lo: number | null; hi: number | null; n: number }[];
  /** 비싼 쪽(상위 25%)과 싼 쪽(하위 25%)에서 따로 적힌 비율 차이가 10%p 이상인 항목 */
  checks: { label: string; top: number; bottom: number }[];
}

export interface SiseBook {
  meta: {
    builtAt: string;
    period: [string, string];
    /** lines = 금액이 적힌 견적 항목 줄 수(자료 파일을 만든 날 기준) */
    counts: { estimates: number; full: number; clean: number; ask: number; lines: number };
    rules: { minPage: number; minThin: number; minFactor: number };
  };
  pages: SisePage[];
  /** 품목 × 평형대 건수 표(10건 미만 칸은 median 없음) */
  table: { item: string; label: string; cells: Record<'20' | '30' | '40' | 'all', { n: number; median?: number | null }> }[];
}

export const sise = raw as unknown as SiseBook;

/** 페이지 아이콘 이름(src/components/sise/SiseIcon.tsx) */
export type SiseIconName = 'home' | 'bath' | 'window' | 'aircon' | 'kitchen' | 'wall';

/**
 * 공개하는 6개(2026-12-22, 계획안 C안: 신규 6 + 기존 글 2편에 분포 박스).
 * 자료 파일에는 표본 30건 이상인 칸이 더 들어 있다 — 늘릴 때는 여기에 한 줄 더하기만 하면 된다.
 * related = 같은 주제를 "설명"하는 공개 블로그 글(시세 페이지는 숫자, 글은 설명). 글 주소는 테스트가 실제 공개 글인지 확인한다.
 * calc = 이어서 쓸 계산기
 */
export const SISE_PUBLISHED: { slug: string; icon: SiseIconName; short: string; calc: { href: string; label: string }; related: { href: string; label: string }[] }[] = [
  { slug: 'full-remodel-30py', icon: 'home', short: '올수리', calc: { href: '/', label: '견적 계산기' }, related: [
    { href: '/blog/74-type-interior-cost', label: '30평 인테리어 예산별 견적' },
    { href: '/blog/budget-5000-interior', label: '34평 5천만원으로 어디까지' },
    { href: '/blog/interior-cost-difference', label: '견적이 업체마다 다른 이유' },
  ] },
  { slug: 'full-remodel-20py', icon: 'home', short: '올수리', calc: { href: '/', label: '견적 계산기' }, related: [
    { href: '/blog/59-type-interior-cost', label: '25평(59타입) 인테리어 비용' },
    { href: '/blog/interior-cost-difference', label: '견적이 업체마다 다른 이유' },
  ] },
  { slug: 'bathroom-30py', icon: 'bath', short: '욕실', calc: { href: '/', label: '견적 계산기' }, related: [
    { href: '/blog/bathroom-remodel-cost', label: '욕실 리모델링 — 덧방·올철거·UBR' },
    { href: '/blog/dry-vs-wet-bathroom-remodel-cost', label: '건식·습식 욕실 비용 차이' },
  ] },
  { slug: 'bathroom-20py', icon: 'bath', short: '욕실', calc: { href: '/', label: '견적 계산기' }, related: [
    { href: '/blog/bathroom-remodel-cost', label: '욕실 리모델링 — 덧방·올철거·UBR' },
    { href: '/blog/dry-vs-wet-bathroom-remodel-cost', label: '건식·습식 욕실 비용 차이' },
  ] },
  { slug: 'window', icon: 'window', short: '샷시', calc: { href: '/', label: '견적 계산기' }, related: [
    { href: '/blog/window-brand-comparison', label: 'KCC·LX 샷시 비교' },
    { href: '/blog/double-window-vs-system-window', label: '이중창과 시스템창 차이' },
    { href: '/blog/partial-window-replacement-cost', label: '샷시 부분 교체(거실만·베란다만)' },
  ] },
  { slug: 'system-aircon', icon: 'aircon', short: '시스템 에어컨', calc: { href: '/', label: '견적 계산기' }, related: [
    { href: '/blog/system-aircon-install', label: '시스템에어컨 설치비용 — 대수별' },
    { href: '/blog/system-aircon-1way-vs-4way-indoor-unit', label: '1way·4way 실내기 차이' },
    { href: '/blog/system-aircon-install-timing-during-renovation', label: '공사 중 설치 시점' },
  ] },
];

/** 페이지 제목(h1·title) — 검색하는 말 그대로. 자료의 h1 대신 쓴다 */
export const SISE_H1: Record<string, string> = {
  'full-remodel-30py': '30평대 아파트 인테리어 비용(올수리)',
  'full-remodel-20py': '20평대 아파트 인테리어 비용(올수리)',
  'bathroom-30py': '30평대 욕실 리모델링 비용(34평 포함)',
  'bathroom-20py': '20평대 욕실 리모델링 비용(24평 포함)',
  window: '샷시 교체 비용',
  'system-aircon': '시스템 에어컨 설치 비용',
};

/** 이 숫자가 무엇인지 한 줄(맨 위) — "집 전체 공사 견적서 안의 ○○ 금액" */
export const SISE_SCOPE: Record<string, string> = {
  'full-remodel-30py': '집 전체 공사 견적서의 합계',
  'full-remodel-20py': '집 전체 공사 견적서의 합계',
  'bathroom-30py': '집 전체 공사 견적서 안의 욕실 금액',
  'bathroom-20py': '집 전체 공사 견적서 안의 욕실 금액',
  window: '집 전체 공사 견적서 안의 샷시 금액(전체 교체)',
  'system-aircon': '집 전체 공사 견적서 안의 시스템 에어컨 금액',
};

/** 기존 블로그 글 본문(첫 소제목 단락 뒤)에 넣는 분포 박스: 글 주소 → 자료 칸 + 박스 이름 */
export const SISE_BLOG_BOX: Record<string, { slug: string; label: string }> = {
  'sink-cabinet-full-replacement-cost': { slug: 'kitchen-30py', label: '30평대 주방 싱크대' },
  // 도배·장판을 둘 다 한 견적 기준 숫자는 아직 없다 → 도배 단독(30평대 집 전체 도배)으로 만든다
  'partial-wallpaper-cost': { slug: 'wallpaper-30py', label: '30평대 집 전체 도배(도배 단독)' },
};

/** 평형대 표에 넣는 최소 건수(그 아래는 빼고, 30건 미만은 "참고"로 흐리게) */
export const BAND_MIN = 20;

const BY_SLUG = new Map(sise.pages.map(p => [p.slug, p]));

/** 공개 중인 시세 페이지 목록(자료에 없는 주소는 빠진다) */
export function publishedPages(): ((typeof SISE_PUBLISHED)[number] & { page: SisePage })[] {
  return SISE_PUBLISHED.flatMap(s => {
    const page = BY_SLUG.get(s.slug);
    // 30건 미만 칸은 자료에 있어도 페이지로 내보내지 않는다
    return page && page.n >= sise.meta.rules.minPage ? [{ ...s, page }] : [];
  });
}

export function getPublished(slug: string) {
  return publishedPages().find(p => p.page.slug === slug) ?? null;
}

export function isPublished(slug: string | null): boolean {
  return !!slug && SISE_PUBLISHED.some(s => s.slug === slug) && BY_SLUG.has(slug);
}

/** 자료 칸(공개 여부와 상관없이) — 블로그 박스가 쓴다 */
export function getPage(slug: string): SisePage | null {
  return BY_SLUG.get(slug) ?? null;
}

export function h1Of(p: SisePage): string {
  return SISE_H1[p.slug] ?? p.h1;
}

/** 만원 → "1,033만원" / "1억 1,200만원" */
export function won(man: number): string {
  if (man >= 10000) {
    const eok = Math.floor(man / 10000);
    const rest = man % 10000;
    return rest ? `${eok}억 ${rest.toLocaleString('ko-KR')}만원` : `${eok}억원`;
  }
  return `${man.toLocaleString('ko-KR')}만원`;
}

/** "2026-12-22" → "2026년 12월" */
export function ym(date: string): string {
  return `${date.slice(0, 4)}년 ${Number(date.slice(5, 7))}월`;
}

/** 검색 결과 제목: "30평대 욕실 리모델링 비용(34평 포함) | 실제 견적 135건 · 가운데 870만원" */
export function seoTitle(p: SisePage): string {
  return `${h1Of(p)} | 실제 견적 ${p.n}건 · 가운데 ${won(p.median)}`;
}

export function seoDescription(p: SisePage): string {
  return `실제 견적서 ${p.n}건 기준 ${p.itemLabel} 금액 가운데 ${won(p.median)}, 절반은 ${p.p25.toLocaleString('ko-KR')}~${won(p.p75)}(부가세 별도). 내 견적이 어디쯤인지 넣어 보세요.`;
}

// ─── 분포 그림·내 견적 위치 ───

/** 내 금액이 견적들 가운데 어디쯤인지: below = 나보다 낮은 견적 수, topPercent = 위에서 몇 %(1~100) */
export function position(values: number[], amount: number): { below: number; above: number; topPercent: number } {
  const below = values.filter(x => x < amount).length;
  const above = values.filter(x => x > amount).length;
  const same = values.length - below - above;
  // 같은 금액은 절반씩 나눠 센다
  const topPercent = Math.min(100, Math.max(1, Math.round(((above + same / 2) / values.length) * 100)));
  return { below, above, topPercent };
}

// ─── 페이지 조각 고르기(자료 값만 쓴다) ───

/** 자료의 "한계"를 짧게 — 숫자를 읽을 때 꼭 알아야 하는 것만 */
const NOTES: Record<string, string> = {
  bathroom: '욕실 수(한 곳·두 곳)가 섞임',
  aircon: '실내기 대수가 섞임 · 배관만 적힌 견적 포함',
  window: '전체 교체로 보이는 견적만(평당 20만원 이상)',
};

export function noteOf(p: SisePage): string | null {
  return NOTES[p.item] ?? null;
}

/**
 * 범위를 크게 벗어난 견적에 보여 줄 "확인해 볼 것"(최대 3개).
 * 1순위: 비싼 쪽과 싼 쪽에서 따로 적힌 비율이 크게 다른 항목 → 2순위: 금액이 갈리는 이유 → 3순위: 같이 적히는 항목
 */
export function checkItems(p: SisePage): { label: string; detail: string | null }[] {
  const out: { label: string; detail: string | null }[] = [];
  const seen = new Set<string>();
  const add = (label: string, detail: string | null) => {
    if (out.length < 3 && !seen.has(label)) {
      seen.add(label);
      out.push({ label, detail });
    }
  };
  for (const c of p.checks) add(c.label, `비싼 쪽 ${c.top}% · 싼 쪽 ${c.bottom}%`);
  for (const f of p.factors) add(f.label, f.groups.map(g => g.label).join(' / '));
  for (const c of p.includes) add(c.label, `따로 적힌 비율 ${c.rate}%`);
  return out;
}

/** 사례 3~4건: 금액이 낮은 쪽부터 고르게(자료는 20·40·50·65·85% 근처 5건 — 가운데 50%는 큰 숫자와 겹쳐 뺀다) */
export function pickCases(p: SisePage): SiseCase[] {
  if (p.cases.length <= 4) return p.cases;
  return p.cases.filter((_, i) => i !== 2).slice(0, 4);
}
