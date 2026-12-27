// 스위치 차액·내역 묶기가 계산기 본체와 어긋나지 않는지 (2026-12-27)
import { describe, expect, it } from 'vitest';
import { calcFlooring } from '../flooring';
import { calcWallpaper } from '../wallpaper';
import { flooringProductCosts, flooringSwitches, sheetThicknessCosts, wallpaperProductCosts, wallpaperSwitches } from '../options';

const F = { mode: '평형', pyeong: 34, bay: 3, scope: '전체' } as const;
const W = { mode: '평형', pyeong: 34, bay: 3, isOld: true, removeOld: true } as const;

describe('스위치 차액', () => {
  it('바닥재: 끈 금액 + 차액 = 켠 금액, 스위치를 켜 둔 채든 끈 채든 같은 차액', () => {
    for (const kind of ['마루', '장판', '데코타일'] as const) {
      const off = calcFlooring({ ...F, kind, baseboard: false }).cost;
      const on = calcFlooring({ ...F, kind, baseboard: true }).cost;
      const s = flooringSwitches({ ...F, kind, baseboard: false });
      expect(off.min + s.baseboard.min).toBe(on.min);
      expect(off.max + s.baseboard.max).toBe(on.max);
      expect(flooringSwitches({ ...F, kind, baseboard: true }).baseboard).toEqual(s.baseboard);
      expect(s.removeOld.min).toBeGreaterThan(0);
    }
  });
  it('도배: 벽지 제거', () => {
    const s = wallpaperSwitches({ ...W, paperType: '실크' });
    expect(calcWallpaper({ ...W, paperType: '실크', removeOld: false }).cost.min + s.removeOld.min).toBe(
      calcWallpaper({ ...W, paperType: '실크' }).cost.min,
    );
  });
});

describe('장판 두께마다의 총액', () => {
  it('그 두께를 골랐을 때의 결과와 같다, 다른 자재는 없음', () => {
    const list = sheetThicknessCosts({ ...F, kind: '장판', baseboard: false })!;
    expect(list.map((t) => t.mm)).toEqual([1.8, 2, 2.2, 2.7, 3.2, 4.5, 5]);
    for (const t of list) {
      const { min, max } = calcFlooring({ ...F, kind: '장판', baseboard: false, thicknessMm: t.mm }).cost;
      expect([t.min, t.max]).toEqual([min, max]);
    }
    expect(sheetThicknessCosts({ ...F, kind: '마루' })).toBeUndefined();
  });
});

describe('제품마다의 총액', () => {
  it('합치면 "아직 안 정했어요" 범위와 같다', () => {
    for (const kind of ['마루', '장판', '데코타일'] as const) {
      const list = flooringProductCosts({ ...F, kind, baseboard: false });
      const { min, max } = calcFlooring({ ...F, kind, baseboard: false }).cost;
      expect([Math.min(...list.map((c) => c.min)), Math.max(...list.map((c) => c.max))]).toEqual([min, max]);
    }
    const paper = wallpaperProductCosts({ ...W });
    const all = (['합지', '실크'] as const).map((paperType) => calcWallpaper({ ...W, paperType }).cost);
    expect(Math.min(...paper.map((c) => c.min))).toBe(Math.min(...all.map((c) => c.min)));
    expect(Math.max(...paper.map((c) => c.max))).toBe(Math.max(...all.map((c) => c.max)));
  });

  it('박스 값이 싸 보여도 한 박스 넓이가 작으면 총액은 더 비싸다(이건 165폭 vs LX 강그린)', () => {
    const list = flooringProductCosts({ ...F, kind: '마루', baseboard: false });
    const of = (code: string) => list.find((c) => c.code === code)!;
    expect(of('igeonmaru_geurin_165pok').min - of('lx_z_in_ganggeurin_peuro_daepyo_gyugyeok').min).toBeGreaterThan(1_000_000);
  });
});

describe('내역 하나로 묶기', () => {
  it('부자재는 하나도 빠짐없이 내역에 있다(목록을 따로 안 그려도 되는 근거)', () => {
    const results = [
      ...(['마루', '장판', '데코타일'] as const).map((kind) => calcFlooring({ ...F, kind })),
      ...(['합지', '실크'] as const).map((paperType) => calcWallpaper({ ...W, paperType })),
    ];
    for (const r of results) {
      const keys = r.cost.breakdown.map((b) => b.key);
      for (const m of r.submaterials) expect(keys).toContain(m.key);
    }
  });
});
