// 욕실 타일 3D 시험판 — 나누기 계산 시험. 기대값은 계획안의 숫자이거나 손으로 센 값이다.
import { describe, expect, it } from 'vitest';
import {
  EDGE_GAP,
  axisSpans,
  doorHole,
  faceSize,
  initialState,
  layoutFace,
  layoutRoom,
  setDim,
  pieceLevel,
  pushForEnd,
  snapPush,
  totals,
  wrapPush,
  type AxisMode,
} from '../layout';

const sizes = (len: number, tile: number, joint: number, mode: AxisMode, push = 0) =>
  axisSpans(len, tile, joint, { mode, push }).map((s) => Math.round(s.size * 10) / 10);

describe('한 방향 나누기', () => {
  it('완성 폭 2,070 · 600 타일 · 줄눈 2 — 네 기준', () => {
    expect(sizes(2070, 600, 2, 'joint')).toEqual([429, 600, 600, 429]); // 계획안 429
    expect(sizes(2070, 600, 2, 'tile')).toEqual([128, 600, 600, 600, 128]);
    expect(sizes(2070, 600, 2, 'start')).toEqual([600, 600, 600, 258]);
    expect(sizes(2070, 600, 2, 'end')).toEqual([258, 600, 600, 600]);
  });

  it('자동은 끝 조각이 넓은 가운데 맞춤을 고른다', () => {
    expect(sizes(2070, 600, 2, 'auto')).toEqual([429, 600, 600, 429]);
  });

  it('높이 2,300 · 300 타일 · 아래 온장이면 천장 조각 180(계획안)', () => {
    const s = sizes(2300, 300, 2, 'start');
    expect(s).toHaveLength(8);
    expect(s.at(-1)).toBe(180);
  });

  it('어떤 폭·밀기에서도 조각+줄눈+양쪽 틈의 합이 벽 폭과 같다', () => {
    for (let len = 700; len <= 3000; len += 37) {
      for (const push of [0, 11, -137.5]) {
        const s = axisSpans(len, 300, 2, { mode: 'joint', push });
        for (let i = 1; i < s.length; i++) expect(s[i].at - (s[i - 1].at + s[i - 1].size)).toBeCloseTo(2, 6);
        // 끝은 틈 3mm. 줄눈이나 1mm 미만 조각이 끝에 걸리면 그만큼만 더 벌어진다
        const left = s[0].at - EDGE_GAP;
        const right = len - EDGE_GAP - (s.at(-1)!.at + s.at(-1)!.size);
        for (const extra of [left, right]) {
          expect(extra).toBeGreaterThanOrEqual(-1e-6);
          expect(extra).toBeLessThan(3);
        }
      }
    }
  });

  it('자동 가운데 맞춤의 끝 조각은 (타일−줄눈)÷2 보다 좁지 않다', () => {
    for (let len = 700; len <= 3000; len++) {
      const s = axisSpans(len, 600, 2, { mode: 'auto', push: 0 });
      expect(s[0].size).toBeGreaterThanOrEqual(299 - 1e-6);
      expect(s[0].size).toBeCloseTo(s.at(-1)!.size, 6);
    }
  });
});

describe('밀기', () => {
  it('오른쪽으로 20 밀면 왼쪽 +20, 오른쪽 −20', () => {
    expect(sizes(2070, 600, 2, 'joint', 20)).toEqual([449, 600, 600, 409]);
  });
  it('끝 조각을 직접 넣으면 그 치수가 나온다', () => {
    for (const mode of ['auto', 'start', 'tile', 'joint', 'end'] as const) {
      expect(sizes(2070, 600, 2, mode, pushForEnd('start', 350, 2070, 600, 2, mode))[0]).toBe(350);
      expect(sizes(2070, 600, 2, mode, pushForEnd('end', 350, 2070, 600, 2, mode)).at(-1)).toBe(350);
    }
  });
  it('한 칸 넘게 밀면 같은 그림으로 돌아온다', () => {
    expect(wrapPush(602 + 10, 600, 2)).toBe(10);
    expect(wrapPush(-602, 600, 2)).toBe(0);
  });
  it('기준 자리 근처에서만 달라붙는다', () => {
    expect(snapPush(5, 12, 2070, 600, 2, 'joint')).toBe(0);
    expect(snapPush(40, 12, 2070, 600, 2, 'joint')).toBe(40);
  });
});

describe('조각 등급', () => {
  it('600 타일 경계', () => {
    expect(pieceLevel(600, 600, 2)).toBe(0);
    expect(pieceLevel(300, 600, 2)).toBe(0);
    expect(pieceLevel(299, 600, 2)).toBe(0); // 가운데 맞춤 최솟값은 반 장으로 본다
    expect(pieceLevel(298, 600, 2)).toBe(1);
    expect(pieceLevel(201, 600, 2)).toBe(1);
    expect(pieceLevel(200, 600, 2)).toBe(2);
    expect(pieceLevel(50, 600, 2)).toBe(2);
    expect(pieceLevel(49, 600, 2)).toBe(3);
  });
  it('작은 타일은 50mm 대신 1/4', () => {
    expect(pieceLevel(26, 100, 2)).toBe(2);
    expect(pieceLevel(24, 100, 2)).toBe(3);
  });
});

describe('면 전체', () => {
  it('안쪽 벽: 온장 14, 자른 장 18(계획안 화면과 같음), 4.76㎡', () => {
    const f = layoutFace(initialState(), 'back');
    expect([f.full, f.cut, f.bad, f.warn]).toEqual([14, 18, 0, 0]);
    expect(f.ends).toEqual({ left: 429, right: 429, bottom: 300, top: 180 });
    expect(f.area).toBeCloseTo(2.07 * 2.3, 6);
  });

  it('붙임 두께 0이면 잰 값이 완성 치수', () => {
    const s = initialState();
    s.room.thickness = 0;
    expect(faceSize(s.room, 'back').w).toBe(2100);
    expect(faceSize(s.room, 'left').w).toBe(1600);
  });

  it('높이 방향을 밀면 네 벽 가로줄이 함께 움직인다', () => {
    const s = initialState();
    s.wallV.push = 20;
    const all = layoutRoom(s);
    const lines = (id: 'back' | 'left') => [...new Set(all[id].cells.map((c) => c.y))];
    expect(lines('back')).toEqual(lines('left'));
    expect(all.back.ends.top).toBe(160);
    expect(all.back.ends.bottom).toBe(18); // 아래에 얇은 조각이 새로 생김
    expect(all.back.bad).toBeGreaterThan(0);
  });

  it('문: 안에서 보면 좌우가 뒤집히고, 문 안 타일은 빠지고, 옆·위 조각을 잰다', () => {
    const s = initialState();
    expect(doorHole(s.room)).toEqual({ x: 1085, y: 0, w: 800, h: 2100 });
    s.faces.front.h = { mode: 'start', push: 0 };
    const f = layoutFace(s, 'front');
    // 칸: 3~603, 605~1205, 1207~1807, 1809~2067 / 문(틈 포함): 1082~1888, 높이 2103
    expect(f.hole).toMatchObject({ left: 1082 - 605, right: 2067 - 1888 });
    // 일곱째 줄은 1815~2115 → 문 위로 12mm
    expect(f.hole!.top).toBe(12);
    // 칸 32 - 셋째 열에서 문 안에 완전히 든 6칸
    expect(f.cells).toHaveLength(26);
    expect(f.full).toBe(7);
    expect(f.area).toBeCloseTo(2.07 * 2.3 - 0.8 * 2.1, 6);
    // 붙는 넓이는 문과 겹치지 않는다
    for (const c of f.cells) for (const p of c.parts) {
      expect(p.x + p.w <= 1082 + 0.01 || p.x >= 1888 - 0.01 || p.y >= 2103 - 0.01).toBe(true);
    }
  });

  it('큰 타일이 문을 걸치면 양옆 조각을 모두 센다(한 장 자리)', () => {
    const s = initialState();
    s.faces.front = { tile: { w: 1200, h: 600, color: '#FFFFFF' }, h: { mode: 'start', push: 885 } };
    const c = layoutFace(s, 'front').cells.filter((v) => v.parts.length === 2 && v.y < 1000);
    expect(c.length).toBeGreaterThan(0);
    expect(c[0].full).toBe(false);
  });

  it('방을 줄이면 문이 벽 안으로 따라 들어온다', () => {
    const r = setDim(initialState().room, 'w', 900);
    expect(r.door).toEqual({ x: 100, w: 800, h: 2100 });
    expect(setDim(r, 'w', 700).door).toEqual({ x: 0, w: 700, h: 2100 });
  });

  it('합계: 벽 네 면을 한 줄로, 타일을 바꾼 면은 따로', () => {
    const s = initialState();
    const a = totals(layoutRoom(s));
    expect(a.map((t) => t.floor)).toEqual([false, true]);
    s.faces.back.tile = { w: 600, h: 600, color: '#FFFFFF' };
    expect(totals(layoutRoom(s))).toHaveLength(3);
  });
});
