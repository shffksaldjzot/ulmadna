// ──────────────────────────────────────────────
// 제품 시트용 — 목록 제품마다의 우리 집 총액을 받아 온다
//
// 시트를 열었을 때만 부르고, 같은 조건이면 받아 둔 값을 다시 쓴다.
// 못 받아도 시트는 그대로 쓸 수 있다(차액 자리만 비고 원래 단가가 보인다).
//
// 작성일: 2026년 12월 27일
// ──────────────────────────────────────────────

'use client';

import { useEffect, useState } from 'react';

/** 제품 코드 → 총액(원) */
export type ProductCosts = Map<string, { min: number; max: number }>;

/** 받아 둔 값 — 조건(요청 글자 그대로)마다 하나 */
const cache = new Map<string, ProductCosts>();

/**
 * @param process 어느 계산기인지
 * @param request 제품만 뺀 지금 조건. 아직 필요 없으면(시트가 닫힘) null
 */
export function useProductCosts(process: 'flooring' | 'wallpaper', request: object | null): ProductCosts | null {
  const key = request ? `${process}:${JSON.stringify(request)}` : null;
  // 새로 받아 온 뒤 화면을 다시 그리게 하는 신호
  const [, setArrived] = useState(0);

  useEffect(() => {
    if (!key || cache.has(key)) return;
    const ctrl = new AbortController();
    fetch(`/api/calc/${process}/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: key.slice(process.length + 1),
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { items?: { code: string; min: number; max: number }[] } | null) => {
        if (!data?.items) return;
        cache.set(key, new Map(data.items.map((i) => [i.code, { min: i.min, max: i.max }])));
        setArrived((n) => n + 1);
      })
      .catch(() => {
        // 끊겼거나 닫혔다 — 차액 없이 보여 준다
      });
    return () => ctrl.abort();
  }, [key, process]);

  return key ? (cache.get(key) ?? null) : null;
}
