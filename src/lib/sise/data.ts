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
}

export interface SiseBook {
  meta: {
    builtAt: string;
    period: [string, string];
    counts: { estimates: number; full: number; clean: number; ask: number };
    rules: { minPage: number; minThin: number; minFactor: number };
  };
  pages: SisePage[];
}

export const sise = raw as unknown as SiseBook;

/**
 * 시험 제작으로 공개하는 10개(2026-12-22). 고른 근거는 docs/인테리어시세_20261222/시험10개_선정표.md.
 * 자료 파일에는 표본 30건 이상인 칸이 더 들어 있다 — 늘릴 때는 여기에 주소 조각을 더하기만 하면 된다.
 * related = 같은 주제를 "설명"하는 블로그 글(시세 페이지는 숫자 조회, 글은 설명으로 역할을 나눈다)
 */
export const SISE_PUBLISHED: { slug: string; icon: string; related: { href: string; label: string }[] }[] = [
  { slug: 'total-30py', icon: 'home', related: [
    { href: '/blog/budget-5000-interior', label: '34평 인테리어 5천만원으로 어디까지 되나' },
    { href: '/blog/interior-cost-difference', label: '인테리어 견적이 업체마다 다른 이유' },
  ] },
  { slug: 'total-20py', icon: 'home', related: [
    { href: '/blog/59-type-interior-cost', label: '59타입(24평) 인테리어 비용' },
    { href: '/blog/interior-cost-difference', label: '인테리어 견적이 업체마다 다른 이유' },
  ] },
  { slug: 'bathroom-30py', icon: 'bath', related: [
    { href: '/blog/bathroom-remodel-cost', label: '욕실 리모델링 비용 — 무엇에 돈이 드나' },
    { href: '/blog/dry-vs-wet-bathroom-remodel-cost', label: '건식·습식 욕실 리모델링 차이' },
  ] },
  { slug: 'kitchen-30py', icon: 'kitchen', related: [
    { href: '/blog/sink-cabinet-full-replacement-cost', label: '싱크대 교체 비용 — 구성별 설명' },
    { href: '/blog/kitchen-countertop-material-cost', label: '싱크대 상판 자재별 비용' },
  ] },
  { slug: 'window-30py', icon: 'window', related: [
    { href: '/blog/partial-window-replacement-cost', label: '샷시 부분 교체 — 거실만·베란다만 바꿀 때' },
    { href: '/blog/double-window-vs-system-window', label: '이중창과 시스템창 차이' },
  ] },
  { slug: 'wallpaper-30py', icon: 'wall', related: [
    { href: '/blog/wallpaper-cost', label: '도배 비용 — 합지와 실크 차이' },
    { href: '/calc/wallpaper', label: '도배 계산기 — 벽지 몇 롤 필요한지' },
  ] },
  { slug: 'flooring-30py', icon: 'floor', related: [
    { href: '/blog/flooring-cost', label: '바닥재 시공 비용 — 종류별 설명' },
    { href: '/calc/flooring', label: '바닥재 계산기' },
  ] },
  { slug: 'doors', icon: 'door', related: [
    { href: '/blog/room-door-replacement-cost', label: '방문 교체 비용 — 문짝·문틀 단가 설명' },
  ] },
  { slug: 'demolition-30py', icon: 'demo', related: [
    { href: '/blog/demolition-cost', label: '철거 비용 — 무엇을 뜯느냐에 따라' },
  ] },
  { slug: 'middle-door', icon: 'gate', related: [
    { href: '/blog/middle-door-cost', label: '중문 설치 비용 — 종류별 설명' },
  ] },
];

const BY_SLUG = new Map(sise.pages.map(p => [p.slug, p]));

/** 공개 중인 시세 페이지 목록(자료에 없는 주소는 빠진다) */
export function publishedPages(): { page: SisePage; icon: string; related: { href: string; label: string }[] }[] {
  return SISE_PUBLISHED.flatMap(s => {
    const page = BY_SLUG.get(s.slug);
    return page ? [{ page, icon: s.icon, related: s.related }] : [];
  });
}

export function getPublished(slug: string) {
  return publishedPages().find(p => p.page.slug === slug) ?? null;
}

export function isPublished(slug: string | null): boolean {
  return !!slug && SISE_PUBLISHED.some(s => s.slug === slug) && BY_SLUG.has(slug);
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

/** 검색 결과에 보이는 제목: "30평대 욕실 리모델링 비용(32~34평) — 실제 견적 135건 · 가운데 870만원" */
export function seoTitle(p: SisePage): string {
  const py = p.band === 'all' ? '' : `(${p.pyMid[0]}~${p.pyMid[1]}평)`;
  return `${p.h1}${py} — 실제 견적 ${p.n}건 · 가운데 ${won(p.median)}`;
}

export function seoDescription(p: SisePage): string {
  const who = p.band === 'all' ? `아파트 실제 견적서 ${p.n}건` : `${p.pyRange[0]}~${p.pyRange[1]}평 아파트 실제 견적서 ${p.n}건`;
  return `${who}에서 ${p.itemLabel} 금액은 가운데 ${won(p.median)}, 절반은 ${won(p.p25)}~${won(p.p75)}이었어요(부가세 별도). 내 견적을 넣으면 어디쯤인지 바로 보여요.`;
}

// ─── 분포 그림·내 견적 위치 ───

export interface Bin {
  from: number;
  to: number;
  count: number;
}

/**
 * 금액 목록을 막대 구간으로 나눈다.
 * 아래 2%·위 2%의 극단값은 양 끝 막대에 모아, 한두 건 때문에 그림이 눌리지 않게 한다.
 * 구간 폭은 10·20·50·100·200·500만원 가운데 막대가 10~16개쯤 나오는 값.
 */
export function makeBins(values: number[]): Bin[] {
  if (values.length === 0) return [];
  const v = [...values].sort((a, b) => a - b);
  const at = (p: number) => v[Math.min(v.length - 1, Math.max(0, Math.round((v.length - 1) * p)))];
  const lo = at(0.02);
  const hi = at(0.98);
  const steps = [10, 20, 50, 100, 200, 500, 1000];
  const step = steps.find(s => (hi - lo) / s <= 16) ?? 1000;
  const start = Math.floor(lo / step) * step;
  const end = Math.max(start + step, Math.ceil((hi + 1) / step) * step);
  const bins: Bin[] = [];
  for (let f = start; f < end; f += step) bins.push({ from: f, to: f + step, count: 0 });
  for (const x of v) {
    const i = Math.min(bins.length - 1, Math.max(0, Math.floor((x - start) / step)));
    bins[i].count += 1;
  }
  return bins;
}

/** 내 금액이 견적들 가운데 어디쯤인지: below = 나보다 낮은 견적 수, topPercent = 위에서 몇 %(1~100) */
export function position(values: number[], amount: number): { below: number; above: number; topPercent: number } {
  const below = values.filter(x => x < amount).length;
  const above = values.filter(x => x > amount).length;
  const same = values.length - below - above;
  // 같은 금액은 절반씩 나눠 센다
  const topPercent = Math.min(100, Math.max(1, Math.round(((above + same / 2) / values.length) * 100)));
  return { below, above, topPercent };
}
