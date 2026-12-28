// 최근 견적 기록·비교 대상 시험(2026-12-28)
import { describe, expect, it } from 'vitest';
import { applyArea, calculate, createDefaultInput, toggleGroup } from '../engine';
import { HISTORY_MAX, parseHistory, previousEstimates, recordEstimate, type HistorySnapshot } from '../history';
import type { EstimateInput } from '../types';

const at = (area: number) => applyArea(createDefaultInput(), area);
let clock = 0;
const rec = (list: HistorySnapshot[], i: EstimateInput, visit?: number) => recordEstimate(list, i, calculate(i), visit, ++clock);
const prev = (list: HistorySnapshot[], i: EstimateInput) => previousEstimates(list, i.basic.area, calculate(i));

describe('이전 견적 기록', () => {
  it('처음 온 사람: 방금 만든 견적은 비교 대상이 아니다', () => {
    const h = rec([], at(34), 1);
    expect(h).toHaveLength(1);
    expect(prev(h, at(34))).toEqual([]);
  });

  it('새로고침(열기만 함)을 여러 번 해도 쌓이지 않고 이전 견적이 남는다', () => {
    let h = rec(rec([], at(34), 1), at(24), 1);
    for (let i = 0; i < 5; i++) h = rec(h, at(24));
    expect(h.map((x) => x.area)).toEqual([24, 34]);
    expect(prev(h, at(24)).map((x) => x.area)).toEqual([34]);
  });

  it('같은 평형에서 스위치를 여러 번 바꿔도 이전 평형 견적이 밀려나지 않는다', () => {
    let h = rec(rec([], at(34), 1), at(24), 1);
    let cur = at(24);
    for (const id of ['film', 'tile', 'middledoor', 'storage', 'window', 'aircon']) h = rec(h, (cur = toggleGroup(cur, id)), 1);
    expect(h.map((x) => x.area)).toEqual([24, 34]);
    expect(h[0].total).toBe(calculate(cur).total);
  });

  it('다음에 와서 고치면 열었을 때의 견적이 비교 대상으로 남는다', () => {
    let h = rec([], at(34), 1);
    h = rec(h, at(34)); // 다시 열림
    const edited = toggleGroup(toggleGroup(at(34), 'film'), 'tile');
    h = rec(rec(h, toggleGroup(at(34), 'film'), 2), edited, 2);
    expect(prev(h, edited).map((x) => x.total)).toEqual([calculate(at(34)).total]);
  });

  it('저장한 견적을 불러와 고쳐도 불러온 것이 남는다', () => {
    let h = rec([], at(34), 1);
    h = rec(h, at(24)); // 내 견적서에서 불러옴(기록에 없던 것)
    h = rec(h, toggleGroup(at(24), 'film'), 2);
    expect(prev(h, toggleGroup(at(24), 'film')).map((x) => x.area)).toEqual([24, 34]);
  });

  it('고쳤다가 되돌리면 겹치는 줄이 생기지 않는다', () => {
    let h = rec([], at(34), 1);
    h = rec(h, toggleGroup(at(34), 'film'), 2);
    h = rec(h, at(34), 2);
    expect(h).toHaveLength(1);
  });

  it('최대 줄 수를 넘지 않고, 금액이 없으면 남기지 않는다', () => {
    let h: HistorySnapshot[] = [];
    for (const a of [18, 24, 27, 30, 34, 40, 50]) h = rec(h, at(a), 1);
    expect(h).toHaveLength(HISTORY_MAX);
    expect(rec(h, createDefaultInput(), 1)).toBe(h);
  });

  it('예전에 같은 견적이 세 줄 쌓여 있던 기록은 한 줄로 읽고, 깨진 값은 버린다', () => {
    const o = calculate(at(34));
    const old = { area: 34, housingType: 'over20', total: o.total, perPyeong: o.perPyeong, processes: o.processes, basis: 2 };
    const raw = JSON.stringify([{ ...old, timestamp: 3 }, { ...old, timestamp: 2 }, { ...old, timestamp: 1 }, null, { area: 3 }]);
    expect(parseHistory(raw)).toHaveLength(1);
    expect(prev(parseHistory(raw), at(34))).toEqual([]);
    expect(parseHistory('{깨짐')).toEqual([]);
    expect(parseHistory(null)).toEqual([]);
  });
});
