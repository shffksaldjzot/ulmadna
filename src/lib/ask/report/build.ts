/**
 * 내 견적서 비교 — 리포트 계산
 *
 * 입력(판독된 견적 한 부) + 시세 자료(sise.json) + 따로 적힌 줄 비율(report-rates.json) → 화면에 그릴 숫자.
 * 숫자는 전부 자료 값과 아래 규칙으로만 만든다(글을 지어내는 단계 없음).
 * 줄 이름(견적서 글자)은 판정에만 쓰고 결과에 넣지 않는다 — 결과의 이름은 모두 이 파일·rules.ts 에 정해 둔 분류 이름.
 *
 * 작성: 2026년 12월 22일
 */
import type { SiseBook, SisePage } from '@/lib/sise/data';
import { position } from '@/lib/sise/data';
import { EXTRA_LINES, FULL_MIN_PP, ITEM_RULES, WORK_INCLUDES, bandOf, hasExtra, itemAmount, toEst, type ReportInput } from './rules';

export interface ReportRates {
  builtAt: string;
  rules: { minN: number };
  bands: Record<string, { n: number; lines: { key: string; label: string; rate: number }[] }>;
}

/** 표본이 이보다 적은 칸은 견주지 않는다 */
export const MIN_SAMPLE = 30;
/** "따로 안 적힌 항목"에 넣는 최소 비율(%) */
export const MISSING_MIN_RATE = 30;

export type Zone = 'below' | 'in' | 'above';

export interface ReportRow {
  item: string;
  label: string;
  /** 만원 */
  amount: number;
  n: number;
  p10: number;
  p25: number;
  median: number;
  p75: number;
  p90: number;
  zone: Zone;
  /** 공개 중인 시세 페이지 주소(없으면 null) */
  href: string | null;
}

export interface Report {
  pyeong: number | null;
  band: '20' | '30' | null;
  bandLabel: string | null;
  full: boolean;
  /** 화면에 알려 줄 "모자란 것" */
  needs: ('pyeong' | 'band' | 'lines' | 'detail')[];
  total: (Omit<ReportRow, 'item' | 'label'> & { topPercent: number }) | null;
  rows: ReportRow[];
  /** 견주지 못한 품목과 까닭 */
  skipped: { label: string; why: 'partial-window' | 'thin' | 'mixed' }[];
  missing: { key: string; label: string; rate: number; n: number }[];
  asks: { kind: 'above' | 'below' | 'missing'; label: string; facts: string }[];
  links: { href: string; label: string }[];
}

const man = (won: number) => Math.round(won / 1e4);
const n = (v: number) => v.toLocaleString('ko-KR');
const zoneOf = (v: number, p25: number, p75: number): Zone => (v < p25 ? 'below' : v > p75 ? 'above' : 'in');

function pageFor(book: SiseBook, slug: string, band: string | null, allBand?: boolean, alsoAll?: boolean): SisePage | null {
  const by = (s: string) => book.pages.find(p => p.slug === s) ?? null;
  let p: SisePage | null = null;
  if (allBand) p = by(slug);
  else {
    if (band) p = by(`${slug}-${band}py`);
    if (!p && alsoAll) p = by(slug);
  }
  return p && p.n >= MIN_SAMPLE ? p : null;
}

export function buildReport(input: ReportInput, book: SiseBook, rates: ReportRates, published: (slug: string) => boolean = () => false): Report {
  const e = toEst(input);
  const band = bandOf(e.py);
  const needs: Report['needs'] = [];
  if (!e.py) needs.push('pyeong');
  else if (!band) needs.push('band');
  const usable = input.lines.some(l => (l.a ?? 0) > 0);
  if (!usable) needs.push('lines');
  if (usable && input.grouped) needs.push('detail');

  // 집 전체 공사인가: 올린 사람이 고른 값이 먼저(단 평당 70만원 미만이면 총액 비교 안 함)
  const full =
    input.scopeChoice === 'full'
      ? !!(e.base && e.py && e.base / e.py >= FULL_MIN_PP)
      : input.scopeChoice === 'partial'
        ? false
        : e.full;

  // ① 총액
  let total: Report['total'] = null;
  if (full && band && e.base) {
    const page = pageFor(book, 'full-remodel', band);
    if (page) {
      const amount = man(e.base);
      total = {
        amount, n: page.n, p10: page.p10, p25: page.p25, median: page.median, p75: page.p75, p90: page.p90,
        zone: zoneOf(amount, page.p25, page.p75), topPercent: position(page.values, amount).topPercent,
        href: published(page.slug) ? `/sise/${page.slug}` : null,
      };
    }
  }

  // ② 공정별
  const rows: ReportRow[] = [];
  const skipped: Report['skipped'] = [];
  const missing = new Map<string, Report['missing'][number]>();
  const lacking = new Map<string, { label: string; rate: number }[]>(); // 품목별 미기재 작업 줄(물어볼 것에 씀)
  for (const rule of ITEM_RULES) {
    // 다른 품목과 한 줄에 섞여 적힌 경우(예: "싱크대, 신발장" 한 줄) — 금액을 가를 수 없어 견주지 않는다
    if (!input.grouped && rule.mixed?.(e)) {
      skipped.push({ label: rule.label, why: 'mixed' });
      continue;
    }
    const a = itemAmount(e, rule);
    if (a === undefined) continue;
    if (a === null) {
      skipped.push({ label: rule.label, why: 'partial-window' });
      continue;
    }
    const page = pageFor(book, rule.slug, band, rule.allBand, rule.alsoAll);
    if (!page) {
      skipped.push({ label: rule.label, why: 'thin' });
      continue;
    }
    const amount = man(a);
    rows.push({
      item: rule.id, label: rule.label, amount, n: page.n, p10: page.p10, p25: page.p25, median: page.median, p75: page.p75, p90: page.p90,
      zone: zoneOf(amount, page.p25, page.p75), href: published(page.slug) ? `/sise/${page.slug}` : null,
    });
    // ③-가: 이 공정에서 흔히 따로 적히는 작업 줄 중 내 견적에 없는 것(줄 이름이 살아 있는 입력만)
    if (input.grouped) continue;
    for (const inc of page.includes) {
      if (!(inc.label in WORK_INCLUDES) || inc.rate < MISSING_MIN_RATE) continue;
      const fn = rule.includes.find(([l]) => l === inc.label)?.[1];
      if (!fn || fn(e)) continue;
      const label = inc.label.replace(/ 따로 적힘$/, '');
      const key = WORK_INCLUDES[inc.label] ?? `${rule.id}:${inc.label}`;
      const cur = missing.get(key);
      if (!cur || cur.rate < inc.rate) missing.set(key, { key, label, rate: inc.rate, n: page.n });
      lacking.set(rule.id, [...(lacking.get(rule.id) ?? []), { label, rate: inc.rate }]);
    }
  }

  // ③-나: 집 전체 공사에서 따로 적히는 줄(보양·입주 청소 …)
  const rb = band ? rates.bands[band] : undefined;
  if (full && rb && rb.n >= MIN_SAMPLE && !input.grouped && usable) {
    for (const x of rb.lines) {
      if (x.rate < MISSING_MIN_RATE) continue;
      const def = EXTRA_LINES.find(d => d.key === x.key);
      if (!def || hasExtra(e, def.re)) continue;
      const cur = missing.get(x.key);
      if (!cur || cur.rate < x.rate) missing.set(x.key, { key: x.key, label: x.label, rate: x.rate, n: rb.n });
    }
  }
  const missingList = [...missing.values()].sort((a, b) => b.rate - a.rate).slice(0, 5);

  // ④ 업체에 물어볼 것(최대 3): 범위를 가장 크게 벗어난 공정 2개 → 따로 안 적힌 항목
  const dev = (r: ReportRow) => (r.zone === 'above' ? (r.amount - r.p75) / r.p75 : r.zone === 'below' ? (r.p25 - r.amount) / r.p25 : 0);
  const asks: Report['asks'] = [];
  const outs = rows.filter(r => r.zone !== 'in').sort((a, b) => dev(b) - dev(a)).slice(0, 2);
  const usedMissing = new Set<string>();
  for (const r of outs) {
    const range = `${n(r.amount)}만원 · 절반 ${n(r.p25)}~${n(r.p75)}만원`;
    if (r.zone === 'above') asks.push({ kind: 'above', label: r.label, facts: range });
    else {
      const lack = (lacking.get(r.item) ?? []).sort((a, b) => b.rate - a.rate)[0];
      if (lack) usedMissing.add(lack.label);
      asks.push({ kind: 'below', label: r.label, facts: lack ? `${range} · ${lack.label} 미기재(${lack.rate}%)` : range });
    }
  }
  for (const m of missingList) {
    if (asks.length >= 3) break;
    if (usedMissing.has(m.label)) continue;
    asks.push({ kind: 'missing', label: m.label, facts: `비슷한 견적 ${m.rate}%에 따로 적힘` });
  }

  // ⑤ 이어지는 곳: 계산기 + 범위 밖 공정(없으면 첫 공정)의 시세 페이지
  const links: Report['links'] = [{ href: '/', label: '견적 계산기' }];
  if (total?.href) links.push({ href: total.href, label: `${band}평대 집 전체 실제 견적` });
  for (const r of [...outs, ...rows]) {
    if (links.length >= 3) break;
    if (r.href && !links.some(l => l.href === r.href)) links.push({ href: r.href, label: `${r.label} 실제 견적` });
  }

  return {
    pyeong: e.py, band, bandLabel: band ? `${band}평대` : null, full, needs, total, rows, skipped,
    missing: missingList, asks, links,
  };
}

/** 리포트에 보여 줄 것이 있는가(없으면 구역을 그리지 않는다) */
export function hasContent(r: Report): boolean {
  return !!r.total || r.rows.length > 0;
}
