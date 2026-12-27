// ──────────────────────────────────────────────
// 욕실 타일 3D 시험판(0단계) — 타일 나누기(와리) 계산. 화면 없는 순수 함수만 둔다.
//
// 하는 일: 욕실 치수(잰 값)에서 붙임 두께를 빼 완성 치수를 만들고, 벽 4면과 바닥에 타일을 줄눈 폭까지
//   실제 mm로 한 장씩 앉혀 온장·자른 장·얇은 조각을 센다. 3D와 정면 도면은 이 결과를 그대로 그린다.
//
// 좌표(mm): 면마다 왼쪽 아래가 (0,0), 오른쪽이 +x, 위가 +y. 벽은 "방 안에서 그 벽을 마주 본" 방향이다.
//   바닥은 문 쪽 벽이 아래(y=0), 안쪽 벽이 위.
//
// 기존 src/lib/tilepro/layout.ts 와 따로 둔 이유: 그쪽은 가운데 맞춤이 "타일 가운데" 한 가지뿐이고
//   벽 끝 틈·밀기 값·조각 등급이 없다. 운영 중인 계산기를 건드리지 않으려고 시험판은 따로 계산한다.
//
// 작성일: 2026년 12월 27일
// ──────────────────────────────────────────────

/** 벽·타일 끝 사이 틈(mm) — 계획안 초깃값, 운영자 확인 전 */
export const EDGE_GAP = 3;
/** 한쪽 벽에 붙는 두께(접착제+타일, mm) — 계획안 초깃값, 운영자 확인 전 */
export const DEFAULT_THICKNESS = 15;
/** 위험 조각 폭(mm) — 이 값과 타일 변의 1/4 중 작은 쪽보다 좁으면 "!" */
export const DANGER_MM = 50;
/** 1mm도 안 되는 조각은 자를 수 없으니 틈으로 본다 */
const MIN_PIECE = 1;
/** 소수 계산 오차 허용(mm) */
const EPS = 0.01;

/** 면 이름 — 안쪽 벽 / 오른쪽 벽 / 문 있는 벽 / 왼쪽 벽 / 바닥 */
export type FaceId = 'back' | 'right' | 'front' | 'left' | 'floor';
export const WALLS: FaceId[] = ['back', 'right', 'front', 'left'];
export const FACES: FaceId[] = [...WALLS, 'floor'];

/** 시작 기준 — 자동 / 왼쪽(아래) 온장 / 타일 가운데 / 줄눈 가운데 / 오른쪽(위) 온장 */
export type AxisMode = 'auto' | 'start' | 'tile' | 'joint' | 'end';
/** 한 방향의 기준과 밀기 값(mm) */
export interface AxisSet {
  mode: AxisMode;
  push: number;
}

export interface Tile {
  w: number;
  h: number;
  color: string;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 조각 등급 — 0 문제없음, 1 노랑(1/2 미만), 2 빨강(1/3 이하), 3 위험(50mm 또는 1/4 미만) */
export type Level = 0 | 1 | 2 | 3;

/** 욕실 — 잰 치수(mm) */
export interface Room {
  /** 문 있는 벽의 길이 */
  w: number;
  /** 문에서 안쪽 벽까지 */
  d: number;
  h: number;
  /** 한쪽 벽에 붙는 두께 */
  thickness: number;
  /** 문 — x는 평면도에서 문 벽의 왼쪽 끝부터(잰 값) */
  door: { x: number; w: number; h: number };
  /** 욕조가 있는 형태인지(그리기만 하고 타일은 빼지 않는다) */
  tub: boolean;
}

/** 면별 설정 */
export interface FaceSet {
  tile: Tile;
  h: AxisSet;
}
export interface LabState {
  room: Room;
  joint: number;
  faces: Record<FaceId, FaceSet>;
  /** 네 벽이 함께 쓰는 높이 방향 기준 — 한 벽을 올리면 네 벽 가로줄이 같이 올라간다 */
  wallV: AxisSet;
  /** 바닥의 안쪽 방향 기준 */
  floorV: AxisSet;
}

/** 한 방향으로 나눈 칸 */
export interface Span {
  at: number;
  size: number;
}

/** 타일 한 장 자리 */
export interface Cell extends Rect {
  /** 실제로 붙는 부분(문에 걸리면 둘 이상) */
  parts: Rect[];
  full: boolean;
  level: Level;
}

export interface FaceLayout {
  id: FaceId;
  /** 완성 폭·높이 */
  w: number;
  h: number;
  tile: Tile;
  cells: Cell[];
  /** 네 끝 조각 치수 */
  ends: { left: number; right: number; bottom: number; top: number };
  /** 문 구멍과 둘레 조각(줄눈에 딱 맞아 자르지 않으면 null) */
  hole: (Rect & { left: number | null; right: number | null; top: number | null }) | null;
  full: number;
  cut: number;
  /** 자른 장 가운데 노랑·빨강(위험 포함) 장수 */
  warn: number;
  bad: number;
  /** 문을 뺀 면적(㎡) */
  area: number;
}

/** 조각 등급 매기기. 가운데 맞춤이 보장하는 폭 (타일−줄눈)÷2 는 반 장으로 쳐서 노랑을 띄우지 않는다 */
export function pieceLevel(size: number, tile: number, joint = 0): Level {
  if (size >= tile - EPS) return 0;
  if (size < Math.min(DANGER_MM, tile / 4) - EPS) return 3;
  if (size <= tile / 3 + EPS) return 2;
  if (size < (tile - joint) / 2 - EPS) return 1;
  return 0;
}

/** 기준별로 "타일 한 장이 시작하는 자리" */
function originOf(mode: Exclude<AxisMode, 'auto'>, len: number, tile: number, joint: number): number {
  if (mode === 'start') return EDGE_GAP;
  if (mode === 'end') return len - EDGE_GAP - tile;
  if (mode === 'tile') return (len - tile) / 2;
  return (len + joint) / 2;
}

/** 시작 자리 하나를 정해 놓고 양 끝까지 칸을 채운다 */
function spansFrom(origin: number, len: number, tile: number, joint: number): Span[] {
  const pitch = tile + joint;
  const lo = EDGE_GAP;
  const hi = len - EDGE_GAP;
  const out: Span[] = [];
  if (!(tile > 0) || hi - lo < MIN_PIECE) return out;
  // 왼쪽 끝을 덮는 첫 타일 번호부터 오른쪽으로
  for (let k = Math.floor((lo - origin) / pitch); origin + k * pitch < hi; k++) {
    const a = Math.max(origin + k * pitch, lo);
    const b = Math.min(origin + k * pitch + tile, hi);
    if (b - a >= MIN_PIECE) out.push({ at: a, size: b - a });
  }
  return out;
}

/** 자동 기준 — 타일 가운데·줄눈 가운데 가운데 끝 조각이 넓은 쪽 */
export function resolveMode(mode: AxisMode, len: number, tile: number, joint: number): Exclude<AxisMode, 'auto'> {
  if (mode !== 'auto') return mode;
  const end = (m: 'tile' | 'joint') => spansFrom(originOf(m, len, tile, joint), len, tile, joint)[0]?.size ?? 0;
  return end('joint') > end('tile') + EPS ? 'joint' : 'tile';
}

/** 한 방향 나누기 */
export function axisSpans(len: number, tile: number, joint: number, set: AxisSet): Span[] {
  const m = resolveMode(set.mode, len, tile, joint);
  return spansFrom(originOf(m, len, tile, joint) + set.push, len, tile, joint);
}

/** 밀기 값을 한 칸(타일+줄눈) 안으로 되돌린다 — 한 칸을 넘게 밀면 같은 그림이라서 */
export function wrapPush(push: number, tile: number, joint: number): number {
  const p = tile + joint;
  const r = ((((push + p / 2) % p) + p) % p) - p / 2;
  return Math.round(r * 100) / 100;
}

/** 끝 조각을 원하는 mm로 맞추는 밀기 값 */
export function pushForEnd(side: 'start' | 'end', size: number, len: number, tile: number, joint: number, mode: AxisMode): number {
  const want = side === 'start' ? EDGE_GAP + size - tile : len - EDGE_GAP - size;
  return wrapPush(want - originOf(resolveMode(mode, len, tile, joint), len, tile, joint), tile, joint);
}

/** 지금 자리가 그 기준의 자리와 같은지 */
export function atMode(m: Exclude<AxisMode, 'auto'>, set: AxisSet, len: number, tile: number, joint: number): boolean {
  const now = originOf(resolveMode(set.mode, len, tile, joint), len, tile, joint) + set.push;
  return Math.abs(wrapPush(originOf(m, len, tile, joint) - now, tile, joint)) < 0.05;
}

/** 끌 때 살짝 달라붙는 자리 — 네 기준 가운데 near(mm) 안에 든 가장 가까운 것 */
export function snapPush(push: number, near: number, len: number, tile: number, joint: number, mode: AxisMode): number {
  const base = originOf(resolveMode(mode, len, tile, joint), len, tile, joint);
  let best = push;
  let gap = near;
  for (const m of ['start', 'tile', 'joint', 'end'] as const) {
    const d = wrapPush(originOf(m, len, tile, joint) - base - push, tile, joint);
    if (Math.abs(d) < gap) {
      gap = Math.abs(d);
      best = push + d;
    }
  }
  return wrapPush(best, tile, joint);
}

/** 완성 치수 — 잰 폭에서 양쪽 붙임 두께를 뺀다. 높이는 계획안대로 잰 값을 그대로 쓴다 */
export function finished(room: Room): { w: number; d: number; h: number } {
  return { w: room.w - 2 * room.thickness, d: room.d - 2 * room.thickness, h: room.h };
}

/** 면의 완성 폭·높이 */
export function faceSize(room: Room, id: FaceId): { w: number; h: number } {
  const f = finished(room);
  if (id === 'floor') return { w: f.w, h: f.d };
  return { w: id === 'back' || id === 'front' ? f.w : f.d, h: f.h };
}

/** 문 구멍 — 문 벽을 방 안에서 마주 보면 평면도와 좌우가 뒤집힌다. 벽 밖으로 나가는 부분은 자른다 */
export function doorHole(room: Room): Rect {
  const W = finished(room).w;
  const right = W - (room.door.x - room.thickness);
  const x0 = Math.max(0, right - room.door.w);
  const x1 = Math.min(W, right);
  return { x: x0, y: 0, w: Math.max(0, x1 - x0), h: Math.min(room.door.h, room.h) };
}

/** 칸에서 문 구멍(둘레 틈 포함)을 뺀 나머지 — 왼쪽·오른쪽·위 */
function subtract(c: Rect, hole: Rect): { left: Rect | null; right: Rect | null; top: Rect | null } | null {
  const hx0 = hole.x - EDGE_GAP;
  const hx1 = hole.x + hole.w + EDGE_GAP;
  const hy1 = hole.y + hole.h + EDGE_GAP;
  const ix0 = Math.max(c.x, hx0);
  const ix1 = Math.min(c.x + c.w, hx1);
  const iy1 = Math.min(c.y + c.h, hy1);
  if (ix1 - ix0 <= EPS || iy1 - c.y <= EPS) return null; // 문과 안 겹침
  const lw = ix0 - c.x;
  const rw = c.x + c.w - ix1;
  const th = c.y + c.h - iy1;
  return {
    left: lw >= MIN_PIECE ? { x: c.x, y: c.y, w: lw, h: c.h } : null,
    right: rw >= MIN_PIECE ? { x: ix1, y: c.y, w: rw, h: c.h } : null,
    top: th >= MIN_PIECE ? { x: ix0, y: iy1, w: ix1 - ix0, h: th } : null,
  };
}

/** 한 면에 타일 깔기 */
export function layoutFace(s: LabState, id: FaceId): FaceLayout {
  const { w, h } = faceSize(s.room, id);
  const { tile, h: hSet } = s.faces[id];
  const j = s.joint;
  const cols = axisSpans(w, tile.w, j, hSet);
  const rows = axisSpans(h, tile.h, j, id === 'floor' ? s.floorV : s.wallV);
  const rect = id === 'front' ? doorHole(s.room) : null;
  const hole: FaceLayout['hole'] = rect && rect.w > 0 ? { ...rect, left: null, right: null, top: null } : null;

  const cells: Cell[] = [];
  let full = 0;
  let warn = 0;
  let bad = 0;
  for (const r of rows) {
    for (const c of cols) {
      const cell: Rect = { x: c.at, y: r.at, w: c.size, h: r.size };
      let parts: Rect[] = [cell];
      // 이 칸에서 재단 폭으로 볼 값들
      const ws: number[] = [];
      const hs: number[] = [];
      const cutBy = hole && subtract(cell, hole);
      if (cutBy) {
        const { left, right, top } = cutBy;
        parts = [left, right, top].filter((p): p is Rect => p !== null);
        if (parts.length === 0) continue; // 문 안에 완전히 들어간 칸
        if (left) ws.push(left.w);
        if (right) ws.push(right.w);
        if (!left && !right) ws.push(cell.w);
        hs.push(top ? top.h : cell.h);
        // 문 둘레 숫자 — 문틀 선이 칸 가운데를 지나갈 때만 재단이 생긴다
        if (left && hole) hole.left = left.w;
        if (right && hole) hole.right = right.w;
        if (top && hole) hole.top = top.h;
      } else {
        ws.push(cell.w);
        hs.push(cell.h);
      }
      const isFull = !cutBy && cell.w >= tile.w - EPS && cell.h >= tile.h - EPS;
      const level = Math.max(...ws.map((v) => pieceLevel(v, tile.w, j)), ...hs.map((v) => pieceLevel(v, tile.h, j))) as Level;
      if (isFull) full++;
      else if (level >= 2) bad++;
      else if (level === 1) warn++;
      cells.push({ ...cell, parts, full: isFull, level });
    }
  }
  const last = <T,>(a: T[]) => a[a.length - 1];
  return {
    id,
    w,
    h,
    tile,
    cells,
    ends: {
      left: cols[0]?.size ?? 0,
      right: last(cols)?.size ?? 0,
      bottom: rows[0]?.size ?? 0,
      top: last(rows)?.size ?? 0,
    },
    hole,
    full,
    cut: cells.length - full,
    warn,
    bad,
    area: (w * h - (hole ? hole.w * hole.h : 0)) / 1e6,
  };
}

/** 다섯 면 모두 */
export function layoutRoom(s: LabState): Record<FaceId, FaceLayout> {
  return Object.fromEntries(FACES.map((id) => [id, layoutFace(s, id)])) as Record<FaceId, FaceLayout>;
}

/** 같은 타일끼리 모은 합계(벽과 바닥은 따로) */
export interface Total {
  key: string;
  floor: boolean;
  tile: Tile;
  full: number;
  cut: number;
  warn: number;
  bad: number;
  area: number;
}
export function totals(all: Record<FaceId, FaceLayout>): Total[] {
  const map = new Map<string, Total>();
  for (const id of FACES) {
    const f = all[id];
    const floor = id === 'floor';
    const key = `${floor ? 'f' : 'w'}${f.tile.w}x${f.tile.h}${f.tile.color}`;
    const t = map.get(key) ?? { key, floor, tile: f.tile, full: 0, cut: 0, warn: 0, bad: 0, area: 0 };
    t.full += f.full;
    t.cut += f.cut;
    t.warn += f.warn;
    t.bad += f.bad;
    t.area += f.area;
    map.set(key, t);
  }
  return [...map.values()];
}

/** 치수 칸마다 넣을 수 있는 범위(mm) */
export type DimKey = 'w' | 'd' | 'h' | 'doorX' | 'doorW' | 'doorH' | 'thickness';
export function dimRange(room: Room, key: DimKey): [number, number] {
  switch (key) {
    case 'w':
    case 'd':
      return [700, 6000];
    case 'h':
      return [1500, 3500];
    case 'doorX':
      return [0, room.w - room.door.w];
    case 'doorW':
      return [400, Math.min(1500, room.w)];
    case 'doorH':
      return [1000, room.h];
    default:
      return [0, 60];
  }
}
export function getDim(room: Room, key: DimKey): number {
  if (key === 'doorX') return room.door.x;
  if (key === 'doorW') return room.door.w;
  if (key === 'doorH') return room.door.h;
  return room[key];
}
/** 치수 하나 바꾸기 — 방이 작아져 문이 벽 밖으로 나가면 문을 벽 안으로 옮긴다 */
export function setDim(room: Room, key: DimKey, v: number): Room {
  const r: Room = { ...room, door: { ...room.door } };
  if (key === 'doorX') r.door.x = v;
  else if (key === 'doorW') r.door.w = v;
  else if (key === 'doorH') r.door.h = v;
  else r[key] = v;
  r.door.w = Math.min(r.door.w, r.w);
  r.door.x = Math.min(r.door.x, r.w - r.door.w);
  r.door.h = Math.min(r.door.h, r.h);
  return r;
}

/** 첫 화면 값 — 욕실 2,100 × 1,600 × 2,300, 벽 600×300, 바닥 300×300, 줄눈 2mm */
export function initialState(): LabState {
  const wall = (): FaceSet => ({ tile: { w: 600, h: 300, color: '#FFFFFF' }, h: { mode: 'auto', push: 0 } });
  return {
    room: { w: 2100, d: 1600, h: 2300, thickness: DEFAULT_THICKNESS, door: { x: 200, w: 800, h: 2100 }, tub: false },
    joint: 2,
    faces: {
      back: wall(),
      right: wall(),
      front: wall(),
      left: wall(),
      floor: { tile: { w: 300, h: 300, color: '#CFCAC2' }, h: { mode: 'auto', push: 0 } },
    },
    wallV: { mode: 'start', push: 0 }, // 젠다이가 없을 때 추천: 아래 온장, 자투리는 천장 쪽
    floorV: { mode: 'auto', push: 0 },
  };
}
