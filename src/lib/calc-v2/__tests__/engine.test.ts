// 홈 견적 계산기 v2 엔진 테스트
//  - 단가표 숫자 자체는 생성기가 다시 만들 때마다 바뀔 수 있으므로, 숫자를 박아 두지 않고 "규칙"을 확인한다.
import { describe, expect, it } from 'vitest';
import {
  applyArea, applyGrade, applyHousingType, autoQty, calcGroup, calculate, createDefaultInput, currentChoice,
  evalAmount, isSumGroup, pricebook, setChoice, setExtra, setQty, toggleGroup, validation,
} from '../engine';
import type { EstimateInput, Grade } from '../types';

/** 평형·등급을 고른 직후의 기본 상태 */
function fresh(area: number, grade: Grade = 'mid'): EstimateInput {
  return applyArea(createDefaultInput(grade), area);
}
const G = (id: string) => pricebook.groups.find(g => g.id === id)!;

describe('단가표 모양', () => {
  it('묶음은 16개이고 id가 겹치지 않는다', () => {
    expect(pricebook.groups).toHaveLength(16);
    expect(new Set(pricebook.groups.map(g => g.id)).size).toBe(16);
  });
  it('묶음마다 고르는 것은 최대 한 가지, 선택지는 2~3개이고 싼 것부터 놓인다', () => {
    for (const g of pricebook.groups) {
      if (!g.choice) continue;
      expect(g.choice.options.length).toBeGreaterThanOrEqual(2);
      expect(g.choice.options.length).toBeLessThanOrEqual(3);
      const amounts = g.choice.options.map(o => calcGroup(g, { id: g.id, enabled: true, choice: o.id, qty: {}, extras: {} }, 34, 'mid').amount);
      for (let i = 1; i < amounts.length; i++) expect(amounts[i], `${g.label} 선택지 순서`).toBeGreaterThanOrEqual(amounts[i - 1]);
    }
  });
  it('모든 값에 출처가 붙어 있다', () => {
    for (const g of pricebook.groups) {
      if (g.base) expect(g.baseSource, `${g.label} 기본 금액`).toBeTruthy();
      for (const o of g.choice?.options ?? []) expect(o.source, `${g.label} ${o.label}`).toBeTruthy();
      for (const q of g.qty) expect(q.source, `${g.label} ${q.label}`).toBeTruthy();
      for (const x of g.extras) expect(x.source, `${g.label} ${x.label}`).toBeTruthy();
    }
  });
  it('선택 항목은 해당 공정 견적의 20% 이상에 따로 적힌 것만 남는다(건수 적은 기존 항목 제외)', () => {
    for (const g of pricebook.groups) {
      for (const x of g.extras) {
        if (g.id === 'expansion' || x.source?.thin) continue; // 확장은 곳별 항목, 건수 적은 항목은 따로 표시
        expect(x.rate, `${g.label} ${x.label}`).toBeGreaterThanOrEqual(20);
      }
    }
  });
});

describe('기본 상태', () => {
  it('평형을 고르기 전에는 0원', () => {
    expect(calculate(createDefaultInput()).total).toBe(0);
  });
  it('평형을 고르면 연식 20년 이상 기준 묶음이 켜진다(확장·에어컨은 꺼짐)', () => {
    const inp = fresh(34);
    const on = inp.groups.filter(g => g.enabled).map(g => g.id);
    expect(on).not.toContain('expansion');
    expect(on).not.toContain('aircon');
    expect(on).toContain('window');
    expect(on).toHaveLength(14);
  });
  it('예상 금액 = 공사비 + 공과잡비·이윤 등, 부가세 포함액 = 예상 금액 + 부가세(화면의 합이 맞아야 한다)', () => {
    for (const area of [18, 24, 34, 45]) {
      const out = calculate(fresh(area));
      expect(out.subtotal).toBe(out.processes.reduce((s, p) => s + p.amount, 0));
      expect(out.total).toBe(out.subtotal + out.overhead);
      expect(out.totalWithVat).toBe(out.total + out.vat);
      expect(out.overhead).toBe(Math.round(out.subtotal * pricebook.meta.overheadRate));
      expect(out.perPyeong).toBe(Math.round(out.total / area));
    }
  });
  it('기본 상태의 묶음 금액은 단가표의 기본 금액식과 같다(공정 합계 보정값)', () => {
    const out = calculate(fresh(34));
    const amt = (id: string) => out.processes.find(p => p.id === id)!.amount;
    expect(amt('woodwork')).toBe(Math.round(evalAmount(G('woodwork').base, 34)));
    expect(amt('wallpaper')).toBe(Math.round(evalAmount(G('wallpaper').base, 34)));
    expect(amt('electrical')).toBe(Math.round(evalAmount(G('electrical').base, 34)));
    expect(amt('plumbing')).toBe(Math.round(evalAmount(G('plumbing').base, 34)));
    // 욕실 + 타일, 주방 + 수납가구는 견적서에서 한 공정이므로 둘을 더한 값이 합계 금액식과 같아야 한다
    const bathTile = G('bathroom').base!.perPyeong * 34;
    expect(amt('bathroom') + amt('tile')).toBe(Math.round(bathTile));
    const storagePp = G('storage').extras.reduce((s, x) => s + x.amount.perPyeong, 0);
    expect(amt('kitchen') + amt('storage')).toBe(Math.round((G('kitchen').base!.perPyeong + storagePp) * 34));
  });
  it('연식은 금액을 깎지 않는다 — 같은 묶음이면 연식이 달라도 금액이 같다', () => {
    const a = calculate(fresh(34));
    const young = applyHousingType(fresh(34), 'under10');
    const b = calculate(young);
    for (const p of b.processes) expect(p.amount).toBe(a.processes.find(x => x.id === p.id)!.amount);
    // 10년 미만이면 철거·창호·설비는 기본으로 꺼진다
    const on = young.groups.filter(g => g.enabled).map(g => g.id);
    expect(on).not.toContain('demolition');
    expect(on).not.toContain('window');
    expect(on).not.toContain('plumbing');
  });
});

describe('등급 단추', () => {
  it('기본 ≤ 중급 ≤ 고급 (묶음마다, 합계도)', () => {
    for (const area of [24, 34, 45]) {
      const [b, m, p] = (['basic', 'mid', 'premium'] as Grade[]).map(g => calculate(fresh(area, g)));
      expect(b.total).toBeLessThan(m.total);
      expect(m.total).toBeLessThan(p.total);
      for (const line of m.processes) {
        const lb = b.processes.find(x => x.id === line.id)!.amount;
        const lp = p.processes.find(x => x.id === line.id)!.amount;
        expect(lb, `${line.name} 기본`).toBeLessThanOrEqual(line.amount);
        expect(lp, `${line.name} 고급`).toBeGreaterThanOrEqual(line.amount);
      }
    }
  });
  it('등급은 등급을 따르는 선택만 바꾼다 — 철거 범위·필름 범위·중문 방식은 그대로', () => {
    for (const id of ['demolition', 'film', 'middledoor']) {
      const g = G(id);
      expect(g.choice!.gradeLinked).toBe(false);
      expect(currentChoice(g, undefined, 'basic')).toBe(currentChoice(g, undefined, 'premium'));
    }
  });
  it('직접 고른 선택은 등급을 바꿔도 남는다', () => {
    let inp = setChoice(fresh(34), 'flooring', 'vinyl');
    inp = applyGrade(inp, 'premium');
    expect(currentChoice(G('flooring'), inp.groups.find(g => g.id === 'flooring'), 'premium')).toBe('vinyl');
  });
});

describe('수량', () => {
  it('평형에서 자동으로 잡힌다(문 수·욕실 수·매립등 수·실내기 대수)', () => {
    const doors = G('woodwork').qty.find(q => q.id === 'doors')!;
    expect(autoQty(doors, 24)).toBeLessThanOrEqual(autoQty(doors, 34));
    expect(autoQty(doors, 34)).toBeLessThanOrEqual(autoQty(doors, 45));
    const baths = G('bathroom').qty.find(q => q.id === 'baths')!;
    expect(autoQty(baths, 18)).toBe(1);
    expect(autoQty(baths, 34)).toBe(2);
    const lights = G('electrical').qty.find(q => q.id === 'downlight')!;
    // 평형 경계에서 갑자기 두 배가 되지 않는다
    expect(Math.abs(autoQty(lights, 30) - autoQty(lights, 29))).toBeLessThanOrEqual(lights.step);
  });
  it('자동 수량 그대로면 금액이 변하지 않고, 바꾼 만큼만 한 개 값으로 움직인다', () => {
    const base = calculate(fresh(34)).processes.find(p => p.id === 'woodwork')!.amount;
    const doors = G('woodwork').qty.find(q => q.id === 'doors')!;
    const auto = autoQty(doors, 34);
    const same = calculate(setQty(fresh(34), 'woodwork', 'doors', auto)).processes.find(p => p.id === 'woodwork')!.amount;
    expect(same).toBe(base);
    const more = calculate(setQty(fresh(34), 'woodwork', 'doors', auto + 1)).processes.find(p => p.id === 'woodwork')!.amount;
    const unit = (doors.unitPrice as Record<string, number>)[G('woodwork').choice!.default];
    expect(more - base).toBe(unit);
  });
  it('시스템 에어컨은 공통비 + 실내기 대수 × 대당 값', () => {
    const g = G('aircon');
    const units = g.qty[0];
    const a = calcGroup(g, { id: 'aircon', enabled: true, qty: { units: 3 }, extras: {} }, 34, 'mid').amount;
    expect(a).toBe(evalAmount(g.base, 34) + 3 * (units.unitPrice as number));
  });
});

describe('포함 항목·선택 항목', () => {
  it('포함 항목을 끄면 그 금액만큼 빠지고, 선택 항목을 켜면 그 금액만큼 더해진다', () => {
    // 포함 항목: 타일 묶음의 현관 타일
    const tileBase = calculate(fresh(34)).processes.find(p => p.id === 'tile')!.amount;
    const entrance = G('tile').extras.find(x => x.id === 'entrance')!;
    expect(entrance.included).toBe(true);
    const off = calculate(setExtra(fresh(34), 'tile', 'entrance', false)).processes.find(p => p.id === 'tile')!.amount;
    expect(tileBase - off).toBe(evalAmount(entrance.amount, 34));
    // 선택 항목: 방문·목공의 첫 선택 항목
    const base = calculate(fresh(34)).processes.find(p => p.id === 'woodwork')!.amount;
    const sel = G('woodwork').extras.find(x => !x.included)!;
    const onAmt = calculate(setExtra(fresh(34), 'woodwork', sel.id, true)).processes.find(p => p.id === 'woodwork')!.amount;
    expect(onAmt - base).toBe(evalAmount(sel.amount, 34));
  });
  it('기본 금액이 있는 묶음의 선택 항목은 "합계 차이로 확인"된 것만 남는다', () => {
    for (const g of pricebook.groups) {
      if (!g.base || isSumGroup(g)) continue;
      for (const x of g.extras) {
        if (x.source?.thin || x.source?.kind !== 'real') continue; // 건수 적은 항목은 확인 못 함 표시로 남는다
        expect(x.source.note, `${g.label} ${x.label}`).toContain('합계 차이로 확인');
      }
    }
  });
  it('항목 합 묶음(타일·수납가구·마감·확장)은 켠 항목의 합이다', () => {
    for (const id of ['tile', 'storage', 'finish', 'expansion']) {
      const g = G(id);
      expect(isSumGroup(g)).toBe(true);
      const amt = calcGroup(g, { id, enabled: true, qty: {}, extras: {} }, 34, 'mid').amount;
      expect(amt).toBe(Math.round(g.extras.filter(x => x.included).reduce((s, x) => s + evalAmount(x.amount, 34), 0)));
    }
  });
  it('묶음을 끄면 그 묶음 금액이 통째로 빠진다', () => {
    const a = calculate(fresh(34));
    const b = calculate(toggleGroup(fresh(34), 'window'));
    expect(a.subtotal - b.subtotal).toBe(a.processes.find(p => p.id === 'window')!.amount);
  });
});

describe('범위 띠', () => {
  it('집 전체 공사 상태에서만 보이고, 계산값 × 검증 배율이다', () => {
    const out = calculate(fresh(34));
    expect(out.fullRemodel).toBe(true);
    expect(out.range).toEqual({ low: Math.round(out.total * validation.range.p25), high: Math.round(out.total * validation.range.p75) });
    const partial = calculate(toggleGroup(fresh(34), 'bathroom'));
    expect(partial.fullRemodel).toBe(false);
    expect(partial.range).toBeNull();
  });
});
