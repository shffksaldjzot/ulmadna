// ──────────────────────────────────────────────
// 도배·바닥재 — "이걸 바꾸면 얼마가 달라지나"를 우리 집 조건으로 계산하는 모음 (서버 전용)
//
//   · 스위치(철거·걸레받이) 하나를 켰을 때와 껐을 때의 금액 차이
//   · 장판 두께마다의 총액
//   · 목록 제품마다의 총액(제품 시트의 차액 표시용)
//
// 계산기 본체(calcFlooring·calcWallpaper)를 조건만 바꿔 여러 번 돌린다 — 산식을 따로 적지 않는다.
// 내보내는 것은 합계 금액뿐이고, 단가·산식은 나가지 않는다.
//
// 작성일: 2026년 12월 27일
// ──────────────────────────────────────────────

import 'server-only';

import { calcFlooring, exposedFlooringProducts, type FlooringCalcInput } from './flooring';
import { calcWallpaper, type WallpaperCalcInput } from './wallpaper';
import { FLOORING_PRODUCTS } from './data/flooring-products';
import { WALLPAPER_PRODUCTS } from './data/wallpaper-products';
import { isShowableFlooringProduct, toFlooringProductOptions } from '@/lib/v1/flooringProductOptions';
import { isShowableWallpaperProduct, toWallpaperProductOptions } from '@/lib/v1/wallpaperProductOptions';
import { productOptionToRequest as flooringRequest } from '@/lib/v1/flooringEngineInput';
import { productOptionToRequest as wallpaperRequest } from '@/lib/v1/wallpaperEngineInput';

/** 금액 범위(원) */
export interface CostRange {
  min: number;
  max: number;
}

/** 켠 금액 − 끈 금액 */
function gap(on: CostRange, off: CostRange): CostRange {
  return { min: on.min - off.min, max: on.max - off.max };
}

/** 바닥재 스위치 두 개의 금액 */
export function flooringSwitches(input: FlooringCalcInput): { removeOld: CostRange; baseboard: CostRange } {
  const cost = (p: Partial<FlooringCalcInput>) => calcFlooring({ ...input, ...p }).cost;
  return {
    removeOld: gap(cost({ removeOld: true }), cost({ removeOld: false })),
    baseboard: gap(cost({ baseboard: true }), cost({ baseboard: false })),
  };
}

/** 도배 스위치(기존 벽지 제거)의 금액 */
export function wallpaperSwitches(input: WallpaperCalcInput): { removeOld: CostRange } {
  const cost = (removeOld: boolean) => calcWallpaper({ ...input, removeOld }).cost;
  return { removeOld: gap(cost(true), cost(false)) };
}

/** 장판 두께마다의 총액 — 목록에 있는 두께만, 얇은 순. 다른 자재면 undefined */
export function sheetThicknessCosts(input: FlooringCalcInput): (CostRange & { mm: number })[] | undefined {
  if (input.kind !== '장판') return undefined;
  const all = exposedFlooringProducts('장판').map((p) => p.thicknessMm);
  const mms = [...new Set(all.filter((t): t is number => t != null))].sort((a, b) => a - b);
  return mms.map((mm) => {
    const { min, max } = calcFlooring({ ...input, product: undefined, thicknessMm: mm }).cost;
    return { mm, min, max };
  });
}

/** 제품 하나로 했을 때의 총액 */
export interface ProductCost extends CostRange {
  code: string;
}

/** 바닥재 — 고른 자재의 목록 제품마다 총액(제품을 골랐을 때의 결과와 같다) */
export function flooringProductCosts(input: FlooringCalcInput): ProductCost[] {
  const out: ProductCost[] = [];
  for (const o of toFlooringProductOptions(FLOORING_PRODUCTS)) {
    if (o.kind !== input.kind || !isShowableFlooringProduct(o)) continue;
    const product = flooringRequest(o);
    if (!product) continue;
    const { min, max } = calcFlooring({ ...input, product }).cost;
    out.push({ code: o.code, min, max });
  }
  return out;
}

/** 도배 — 목록 제품마다 총액. 시트에 합지·실크가 같이 있어 두 종류를 다 낸다 */
export function wallpaperProductCosts(input: WallpaperCalcInput): ProductCost[] {
  const out: ProductCost[] = [];
  for (const o of toWallpaperProductOptions(WALLPAPER_PRODUCTS)) {
    if (!isShowableWallpaperProduct(o)) continue;
    const product = wallpaperRequest(o);
    if (!product) continue;
    const { min, max } = calcWallpaper({ ...input, paperType: o.kind, product }).cost;
    out.push({ code: o.code, min, max });
  }
  return out;
}
