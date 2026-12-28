// PDF 쪽 나누기 시험(2026-12-28)
import { describe, expect, it } from 'vitest';
import { paginate } from './pdf-generator';

const h = (...hs: number[]) => hs.map((height) => ({ height }));

describe('paginate', () => {
  it('다 들어가면 한 쪽', () => {
    expect(paginate(h(30, 30, 40), 100)).toEqual([[0, 1, 2]]);
  });
  it('조각은 쪼개지지 않고 빠짐없이 순서대로 들어간다', () => {
    const pages = paginate(h(40, 40, 40, 40, 40), 100);
    expect(pages.flat()).toEqual([0, 1, 2, 3, 4]);
    expect(pages.every((p) => p.length <= 2)).toBe(true);
  });
  it('마지막 쪽이 거의 비지 않게 앞쪽 조각을 넘긴다', () => {
    expect(paginate(h(20, 20, 20, 20, 20, 10), 100)).toEqual([[0, 1, 2], [3, 4, 5]]);
  });
  it('표 머리줄은 첫 줄과 같은 쪽에 있다', () => {
    const blocks = [{ height: 70 }, { height: 20, keepWithNext: true }, { height: 30 }, { height: 30 }];
    expect(paginate(blocks, 100)).toEqual([[0], [1, 2, 3]]);
  });
});
