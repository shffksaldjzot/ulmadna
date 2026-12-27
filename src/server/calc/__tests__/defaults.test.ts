// 기본값 3가지(장판 2.2T · 걸레받이 끔 · 합지 광폭)와 옛 링크 금액 유지 (2026-12-27)
import { describe, expect, it } from 'vitest';
import { calcFlooring } from '../flooring';
import { calcWallpaper } from '../wallpaper';
import { parseInput as parseFlooring } from '../validate/flooring';
import { parseInput as parseWallpaper } from '../validate/wallpaper';
import { FLOORING_PRODUCTS } from '../data/flooring-products';
import { WALLPAPER_PRODUCTS } from '../data/wallpaper-products';
import { toFlooringProductOptions } from '@/lib/v1/flooringProductOptions';
import { toWallpaperProductOptions } from '@/lib/v1/wallpaperProductOptions';
import { toEngineInput as toF } from '@/lib/v1/flooringEngineInput';
import { toEngineInput as toW } from '@/lib/v1/wallpaperEngineInput';
import {
  DEFAULT_FLOORING_FORM,
  DEFAULT_SHEET_THICKNESS_MM,
  decodeFlooringForm,
  encodeFlooringForm,
  type FlooringFormState,
} from '@/lib/v1/flooringQuery';
import { DEFAULT_CALC_FORM, decodeWallpaperForm, encodeWallpaperForm, type WallpaperFormState } from '@/lib/v1/wallpaperQuery';

const fp = toFlooringProductOptions(FLOORING_PRODUCTS);
const wp = toWallpaperProductOptions(WALLPAPER_PRODUCTS);

/** 링크로 만들었다가 다시 열어 계산한다(공유 화면과 같은 길) */
const floor = (s: FlooringFormState) => calcFlooring(parseFlooring(toF(decodeFlooringForm(encodeFlooringForm(s))!, fp)));
const paper = (s: WallpaperFormState) => {
  const e = toW(decodeWallpaperForm(encodeWallpaperForm(s))!, wp)!;
  return calcWallpaper(parseWallpaper({ ...e.base, ...e.paper }));
};
const range = (r: { cost: { min: number; max: number } }) => [r.cost.min, r.cost.max];

describe('바꾸기 전에 만든 링크는 보낸 사람이 본 금액 그대로', () => {
  // 옛 화면이 실제로 링크에 담던 모양 — 걸레받이가 켜져 있고, 두께·광폭 칸이 없다.
  // 금액은 기본값을 바꾸기 전 코드로 뽑아 둔 값이다.
  const oldFloor = { view: 'simple', pyeong: 34, areaUnit: '평', bay: 3, scope: '전체', removeOld: true, baseboard: true } as const;
  const oldPaper = {
    mode: '평형', pyeong: 34, areaUnit: '평', bay: 3, scope: '전체', ceiling: true, target: 'both', removeOld: true, view: 'simple',
  } as const;

  it('바닥재', () => {
    expect(range(floor({ ...oldFloor, kind: '마루' }))).toEqual([3826000, 6494000]);
    expect(range(floor({ ...oldFloor, kind: '장판' }))).toEqual([2081000, 4981000]);
    expect(range(floor({ ...oldFloor, kind: '데코타일' }))).toEqual([2482000, 3822000]);
    // 걸레받이 칸이 아예 없는 링크도 켬으로 본다
    expect(range(floor({ ...oldFloor, baseboard: undefined, kind: '마루' }))).toEqual([3826000, 6494000]);
  });
  it('도배', () => {
    const hapji = paper({ ...oldPaper, paperType: '합지' });
    expect(range(hapji)).toEqual([2445000, 3386000]);
    expect(hapji.quantity.rollsRange).toEqual({ min: 19, max: 46 });
    expect(range(paper({ ...oldPaper, paperType: '실크' }))).toEqual([3887000, 5743000]);
  });
});

describe('새 기본값', () => {
  it('장판 2.2T — 그 두께 제품만', () => {
    const r = floor({ ...DEFAULT_FLOORING_FORM, kind: '장판', thicknessMm: DEFAULT_SHEET_THICKNESS_MM });
    expect(range(r)).toEqual([1933000, 2248000]);
    expect(r.cost.breakdown.some((b) => b.key === 'baseboard')).toBe(false);
  });
  it('합지 광폭 — 롤 수가 한 값', () => {
    const r = paper({ ...DEFAULT_CALC_FORM, paperType: '합지' });
    expect(range(r)).toEqual([2694000, 3386000]);
    expect(r.quantity.rollsRange).toEqual({ min: 19, max: 19 });
  });
  it('두께는 제품을 고르면 보내지 않는다, 없는 두께면 전체로', () => {
    const p = fp.find((x) => x.kind === '장판' && x.price && x.rollWidthM)!;
    expect(toF({ ...DEFAULT_FLOORING_FORM, kind: '장판', thicknessMm: 2.2, productCode: p.code }, fp)!.thicknessMm).toBeUndefined();
    const f = { ...DEFAULT_FLOORING_FORM, kind: '장판' as const };
    expect(range(floor({ ...f, thicknessMm: 9 }))).toEqual(range(floor(f)));
  });
});
