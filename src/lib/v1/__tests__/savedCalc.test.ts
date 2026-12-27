import { describe, expect, it } from 'vitest';
import { isSavedCalcInput, savedCalcHref } from '../savedCalc';
import { DEFAULT_FLOORING_FORM, decodeFlooringForm, encodeFlooringForm } from '../flooringQuery';

const saved = (d: string) => ({ calc: 'flooring' as const, d, summary: '34평', min: 1, max: 2, basic: { area: 34, housingType: '' } });

describe('저장된 계산 결과', () => {
  it('저장한 조건이 다시 여는 주소에서 그대로 풀린다', () => {
    const form = { ...DEFAULT_FLOORING_FORM, kind: '장판' as const };
    const v = saved(encodeFlooringForm(form));
    expect(isSavedCalcInput(v)).toBe(true);
    expect(decodeFlooringForm(new URL(savedCalcHref(v), 'http://x').searchParams.get('d'))).toEqual(form);
  });
  it('홈 견적·이상한 값은 계산 결과로 보지 않는다', () => {
    expect(isSavedCalcInput({ basic: { area: 34, housingType: 'over20' }, groups: [] })).toBe(false);
    expect(isSavedCalcInput(saved('abc&ref=1'))).toBe(false);
    expect(isSavedCalcInput({ ...saved('abc'), calc: '../admin' })).toBe(false);
    expect(isSavedCalcInput(null)).toBe(false);
  });
});
