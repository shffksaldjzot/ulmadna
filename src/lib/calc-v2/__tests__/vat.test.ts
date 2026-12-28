// 부가세 포함 표시 시험(2026-12-28)
import { describe, expect, it } from 'vitest';
import { applyArea, calculate, createDefaultInput } from '../engine';
import { costRowsMan, perPyeongWithVat, toMan, withVat } from '../vat';

const at = (area: number) => calculate(applyArea(createDefaultInput(), area));

describe('부가세 포함 금액', () => {
  it('저장된 공급가에서 다시 만든 값 = 엔진이 낸 부가세 포함액(예전 저장분도 같은 식)', () => {
    for (let area = 10; area <= 80; area++) {
      const o = at(area);
      expect(withVat(o.total)).toBe(o.totalWithVat);
      expect(perPyeongWithVat(o.total, area)).toBe(Math.round(o.totalWithVat / area));
    }
  });

  it('내역 세 줄을 더하면 합계와 같고, 줄마다 실제 값과 1만원 미만 차이', () => {
    for (let area = 10; area <= 80; area++) {
      const o = at(area);
      const r = costRowsMan(o);
      expect(r.subtotal + r.overhead + r.vat).toBe(r.total);
      expect(r.total).toBe(toMan(o.totalWithVat));
      expect(Math.abs(r.subtotal - o.subtotal / 1e4)).toBeLessThan(1);
      expect(Math.abs(r.overhead - o.overhead / 1e4)).toBeLessThan(1);
      expect(Math.abs(r.vat - o.vat / 1e4)).toBeLessThan(1);
    }
  });

  it('평형이 없으면 평당 금액은 0', () => {
    expect(perPyeongWithVat(0, 0)).toBe(0);
  });
});
