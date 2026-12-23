// 행동 측정 구간 값 시험(2026-12-23)
import { describe, expect, it } from 'vitest';
import { clip, secBand, totalBand } from './behavior';

describe('구간 값', () => {
  it('머문 초', () => {
    expect([5, 12, 45, 90, 400].map(secBand)).toEqual(['5-10', '10-30', '30-60', '60-180', '180+']);
  });
  it('예상 금액(원 → 만원 구간)', () => {
    expect(totalBand(0)).toBe('0');
    expect(totalBand(38_000_000)).toBe('3000-5000');
    expect(totalBand(120_000_000)).toBe('8000+');
  });
  it('구역 제목 자르기', () => {
    expect(clip('  가  나 다 ', 3)).toBe('가 나');
  });
});
