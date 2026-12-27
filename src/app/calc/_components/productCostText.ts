// ──────────────────────────────────────────────
// 제품 시트 — "우리 집 기준 차액" 글자 만들기 (도배·바닥재 공용)
//
// 작성일: 2026년 12월 27일
// ──────────────────────────────────────────────

import { formatManShort, toMan } from '@/lib/v1/money';
import type { ProductCosts } from '@/lib/v1/useProductCosts';

type Cost = { min: number; max: number };

/** 범위의 가운데(원) — 차액·정렬은 이 값으로 잰다 */
export const midOf = (c: Cost) => (c.min + c.max) / 2;

/** 기준 제품과의 차이 — "기준" · "+52만" · "−20만" */
export function diffText(cost: Cost | undefined, base: Cost | undefined, isBase: boolean): string | undefined {
  if (!cost || !base) return undefined;
  if (isBase) return '기준';
  const man = toMan(midOf(cost) - midOf(base));
  return `${man < 0 ? '−' : '+'}${Math.abs(man).toLocaleString('ko-KR')}만`;
}

/** 여러 제품을 합친 총액 범위 — "아직 안 정했어요" 줄. 하나도 없으면 비운다 */
export function totalText(codes: string[], costs: ProductCosts | null): string | undefined {
  const found = codes.map((c) => costs?.get(c)).filter((c): c is Cost => !!c);
  if (found.length === 0) return undefined;
  return formatManShort(Math.min(...found.map((c) => c.min)), Math.max(...found.map((c) => c.max)));
}

/** 만원 단위 한 자리 — 72438 → "7.2만" */
export function manOne(won: number): string {
  return `${Number((won / 10000).toFixed(1))}만`;
}
