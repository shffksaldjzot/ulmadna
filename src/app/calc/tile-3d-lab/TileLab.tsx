// ──────────────────────────────────────────────
// 욕실 타일 3D 시험판(0단계) — 화면 조립
//
// 휴대폰: 3D 화면 ↔ 정면 화면 두 가지. 3D에서 벽·바닥을 누르면 그 면이 정면으로 펼쳐진다.
// PC(1024px 이상): 왼쪽 치수·타일, 가운데 정면, 오른쪽 3D·합계를 한 화면에.
// 끄는 동안에는 정면 도면만 다시 계산하고, 손을 떼면 3D와 합계를 갱신한다.
//
// 저장·공유·금액은 이 단계에 없다. 새로 열면 처음 값으로 돌아간다.
//
// 작성일: 2026년 12월 27일
// ──────────────────────────────────────────────
'use client';

import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  WALLS,
  atMode,
  faceSize,
  initialState,
  layoutFace,
  layoutRoom,
  pushForEnd,
  snapPush,
  totals,
  wrapPush,
  type AxisSet,
  type FaceId,
  type LabState,
  type Tile,
} from '@/lib/tile3d/layout';
import FlatView, { type Axis, type EndKey } from './FlatView';
import RoomView from './RoomView';
import { DimPanel, TilePanel, type Target } from './panels';
import { BTN, CountRow, FACE_NAME, FaceMap, Icon, NumPad, OFF, ON, fmt } from './parts';

/** 넘겨 보는 순서 — 안쪽 벽에서 오른쪽으로 한 바퀴, 마지막이 바닥 */
const TURN: FaceId[] = ['back', 'right', 'front', 'left', 'floor'];

const QUERY = '(min-width: 1024px)';
const useWide = () =>
  useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(QUERY);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(QUERY).matches,
    () => false,
  );

/** 고른 면·방향의 기준 값 */
const getAxis = (s: LabState, id: FaceId, axis: Axis): AxisSet => (axis === 'h' ? s.faces[id].h : id === 'floor' ? s.floorV : s.wallV);
/** 높이 방향은 네 벽이 한 값을 같이 쓴다 */
const withAxis = (s: LabState, id: FaceId, axis: Axis, v: AxisSet): LabState => {
  if (axis === 'h') return { ...s, faces: { ...s.faces, [id]: { ...s.faces[id], h: v } } };
  return id === 'floor' ? { ...s, floorV: v } : { ...s, wallV: v };
};

/** 시작 기준 그림 — 짙은 칸이 온장, 옅은 칸이 자투리, 점선이 벽 가운데 */
function ModeIcon({ mode, axis }: { mode: 'start' | 'tile' | 'joint' | 'end'; axis: Axis }) {
  const bars = {
    start: [[2, 18, 1], [22, 18, 1], [42, 8, 0]],
    tile: [[2, 12, 0], [16, 20, 1], [38, 12, 0]],
    joint: [[2, 5, 0], [8.5, 16.5, 1], [27, 16.5, 1], [45, 5, 0]],
    end: [[2, 8, 0], [12, 18, 1], [32, 18, 1]],
  }[mode];
  return (
    <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden style={axis === 'v' ? { transform: 'rotate(-90deg)' } : undefined}>
      {bars.map(([x, w, full]) => (
        <rect key={x} x={x} y="17" width={w} height="18" fill={full ? '#B9A588' : '#EADFCD'} />
      ))}
      {(mode === 'tile' || mode === 'joint') && <path d="M26 11v30" stroke="var(--accent)" strokeWidth="2" strokeDasharray="4 3" />}
    </svg>
  );
}

export default function TileLab() {
  const wide = useWide();
  const [state, setState] = useState<LabState>(initialState);
  /** 정면으로 펼친 면(휴대폰에서 null 이면 3D 화면) */
  const [picked, setPicked] = useState<FaceId | null>(null);
  const [axis, setAxis] = useState<Axis>('h');
  /** 끄는 중인 밀기 값 — 손을 떼면 state 로 옮긴다 */
  const [live, setLive] = useState<{ axis: Axis; set: AxisSet } | null>(null);
  const [sheet, setSheet] = useState<'dims' | 'tile' | EndKey | null>(null);
  // 벽을 펼친 상태에서는 그 벽만, 3D 화면에서는 네 벽을 바꾸는 것이 처음 값
  const [target, setTarget] = useState<Target>('face');
  const [no3d, setNo3d] = useState(false);

  const face = picked ?? (wide || no3d ? 'back' : null);
  const all = useMemo(() => layoutRoom(state), [state]);
  const flat = useMemo(() => {
    if (!face) return null;
    return live ? layoutFace(withAxis(state, face, live.axis, live.set), face) : all[face];
  }, [state, all, face, live]);
  const sum = useMemo(() => totals(all), [all]);
  const roomData = useMemo(() => ({ faces: all, joint: state.joint, tub: state.room.tub, selected: wide ? face : null }), [all, state.joint, state.room.tub, wide, face]);

  const pick = useCallback((id: FaceId) => {
    setPicked(id);
    setAxis('h');
    setSheet(null);
  }, []);
  const fail = useCallback(() => setNo3d(true), []);

  /** 고른 면의 방향별 길이와 타일 변 */
  const span = (a: Axis) => {
    const size = faceSize(state.room, face!);
    const t = state.faces[face!].tile;
    return a === 'h' ? { len: size.w, tile: t.w } : { len: size.h, tile: t.h };
  };
  const setPush = (a: Axis, push: number) => {
    const cur = getAxis(state, face!, a);
    setState(withAxis(state, face!, a, { ...cur, push: wrapPush(push, span(a).tile, state.joint) }));
  };

  // 손을 뗄 때 마지막 밀기 값을 잃지 않도록 따로 들고 있는다
  const liveRef = useRef(live);
  const onDrag = (a: Axis, mm: number, near: number) => {
    const cur = getAxis(state, face!, a);
    const { len, tile } = span(a);
    const push = snapPush(Math.round(cur.push + mm), near, len, tile, state.joint, cur.mode);
    if (a !== axis) setAxis(a);
    liveRef.current = { axis: a, set: { ...cur, push } };
    setLive(liveRef.current);
  };
  const onDrop = () => {
    const l = liveRef.current;
    if (l) setState(withAxis(state, face!, l.axis, l.set));
    liveRef.current = null;
    setLive(null);
  };

  // ── 타일 칸이 바꿀 면 ──
  const targets: Target[] = !face ? ['walls', 'floor'] : face === 'floor' ? ['floor'] : ['face', 'walls'];
  const tgt = targets.includes(target) ? target : targets[0];
  const tgtFaces: FaceId[] = tgt === 'walls' ? WALLS : tgt === 'floor' ? ['floor'] : [face!];
  const tgtTile = state.faces[tgt === 'walls' && face && face !== 'floor' ? face : tgtFaces[0]].tile;
  const setTile = (t: Tile) => {
    const faces = { ...state.faces };
    for (const id of tgtFaces) faces[id] = { ...faces[id], tile: t };
    setState({ ...state, faces });
  };

  const room3d = <RoomView data={roomData} onPick={pick} onFail={fail} />;
  const dims = <DimPanel room={state.room} onChange={(room) => setState({ ...state, room })} onClose={wide ? undefined : () => setSheet(null)} />;
  const tilePanel = (
    <TilePanel targets={targets} target={tgt} onTarget={setTarget} tile={tgtTile} onTile={setTile} joint={state.joint} onJoint={(joint) => setState({ ...state, joint })} />
  );
  const manyWalls = sum.filter((t) => !t.floor).length > 1;
  const totalRows = (
    <div data-totals className="max-h-[104px] overflow-y-auto">
      {sum.map((t) => (
        <CountRow {...t} key={t.key} icon={t.floor ? 'floor' : 'walls'} color={t.tile.color} size={manyWalls ? `${t.tile.w}×${t.tile.h}` : undefined} />
      ))}
    </div>
  );

  // ── 정면 화면의 아래 조작부 ──
  let controls: React.ReactNode = null;
  if (face && flat) {
    const cur = live?.axis === axis ? live.set : getAxis(state, face, axis);
    const { len, tile } = span(axis);
    // 밀어서 같은 자리에 온 경우에도 그 기준 단추를 켜 준다
    const on = (m: 'start' | 'tile' | 'joint' | 'end') => atMode(m, cur, len, tile, state.joint);
    controls = (
      <div className="flex flex-col gap-2">
        <CountRow icon={face === 'floor' ? 'floor' : 'wall'} color={flat.tile.color} full={flat.full} cut={flat.cut} warn={flat.warn} bad={flat.bad} area={flat.area} />
        <div className="grid grid-cols-4 gap-1.5">
          {(['start', 'tile', 'joint', 'end'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-label={(axis === 'h' ? { start: '왼쪽 온장', tile: '타일 가운데', joint: '줄눈 가운데', end: '오른쪽 온장' } : { start: '아래 온장', tile: '타일 가운데', joint: '줄눈 가운데', end: '위 온장' })[m]}
              aria-pressed={on(m)}
              onClick={() => setState(withAxis(state, face, axis, { mode: m, push: 0 }))}
              className={`${BTN} ${on(m) ? ON : OFF}`}
            >
              <ModeIcon mode={m} axis={axis} />
            </button>
          ))}
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {[-10, -1, 0, 1, 10].map((n) =>
            n === 0 ? (
              <button key={n} type="button" aria-label={axis === 'h' ? '위아래로 밀기' : '좌우로 밀기'} onClick={() => setAxis(axis === 'h' ? 'v' : 'h')} className={`${BTN} ${ON}`}>
                <Icon name={axis === 'h' ? 'horizontal' : 'vertical'} />
              </button>
            ) : (
              <button key={n} type="button" onClick={() => setPush(axis, cur.push + n)} className={`${BTN} ${OFF}`}>
                {n > 0 ? `+${n}` : `−${-n}`}
              </button>
            ),
          )}
        </div>
      </div>
    );
  }
  const flatView = face && flat && (
    <FlatView
      face={flat}
      joint={state.joint}
      axis={axis}
      measured={face === 'left' || face === 'right' ? state.room.d : state.room.w}
      onDrag={onDrag}
      onDrop={onDrop}
      onEnd={(k) => setSheet(k)}
    />
  );

  // ── 끝 조각 숫자 직접 넣기 ──
  let endPad: React.ReactNode = null;
  if (face && (sheet === 'left' || sheet === 'right' || sheet === 'bottom' || sheet === 'top')) {
    const a: Axis = sheet === 'left' || sheet === 'right' ? 'h' : 'v';
    const { len, tile } = span(a);
    const side = sheet === 'left' || sheet === 'bottom' ? 'start' : 'end';
    endPad = (
      <NumPad
        key={sheet}
        icon={a === 'h' ? 'horizontal' : 'vertical'}
        value={Math.round(all[face].ends[sheet])}
        range={[1, Math.min(Math.floor(tile), Math.floor(len - 6))]}
        onChange={(v) => {
          setAxis(a);
          setPush(a, pushForEnd(side, v, len, tile, state.joint, getAxis(state, face, a).mode));
        }}
        onNext={() => setSheet(null)}
        last
      />
    );
  }
  const turn = (d: number) => pick(TURN[(TURN.indexOf(face!) + d + TURN.length) % TURN.length]);
  const sheetBody = sheet === 'dims' ? dims : sheet === 'tile' ? tilePanel : endPad;

  const sheetNode = sheetBody && (
    <div className="absolute inset-0 z-10 flex flex-col justify-end lg:items-center" data-sheet>
      <button type="button" aria-label="닫기" className="absolute inset-0 bg-black/25" onClick={() => setSheet(null)} />
      <div className="relative w-full lg:w-[400px] max-h-full overflow-y-auto overscroll-contain bg-bg rounded-t-3xl px-4 pt-2 pb-[max(12px,env(safe-area-inset-bottom))]">
        <div className="flex justify-end">
          <button type="button" aria-label="닫기" onClick={() => setSheet(null)} className="h-11 w-14 -mr-2 flex items-center justify-center text-ink-2">
            <Icon name="close" />
          </button>
        </div>
        {sheetBody}
      </div>
    </div>
  );

  // 사이트 상단바까지 덮는 전체 화면 — 손가락으로 돌리고 밀 때 페이지가 같이 움직이지 않게
  const shell = 'fixed inset-0 z-[60] bg-bg text-ink overflow-hidden overscroll-none';

  if (wide) {
    return (
      <main className={`${shell} grid grid-cols-[380px_minmax(0,1fr)_minmax(360px,420px)]`}>
        <h1 className="sr-only">욕실 타일 3D</h1>
        <div className="overflow-y-auto p-5 border-r border-line flex flex-col gap-6">
          {dims}
          {tilePanel}
        </div>
        <div className="flex flex-col min-h-0 p-5">
          <div className="flex-1 min-h-0">{flatView}</div>
          <div className="w-full max-w-[560px] mx-auto pt-3">{controls}</div>
        </div>
        <div className="border-l border-line flex flex-col min-h-0">
          {!no3d && <div className="flex-1 min-h-0">{room3d}</div>}
          <div className="p-5 flex flex-col gap-4">
            <FaceMap value={face} onPick={pick} className="w-[220px] h-[140px] mx-auto" />
            {totalRows}
          </div>
        </div>
        {endPad && sheetNode}
      </main>
    );
  }

  const tileLabel = (t: Tile) => `${fmt(t.w)}×${fmt(t.h)}`;
  return (
    <main className={`${shell} flex flex-col`}>
      <h1 className="sr-only">욕실 타일 3D</h1>
      {/* 3D 화면 — 정면으로 갔다가 돌아와도 보던 각도가 남도록 숨기기만 한다 */}
      {!no3d && (
        <div className={face ? 'hidden' : 'flex-1 min-h-0 flex flex-col'}>
          <div className="flex-1 min-h-0">{room3d}</div>
          <div className="px-4 pt-1 pb-[max(12px,env(safe-area-inset-bottom))]">
            {totalRows}
            <div className="flex gap-3 mt-2">
              <FaceMap value={null} onPick={pick} className="flex-1 h-[120px]" />
              <div className="flex-1 flex flex-col gap-2">
                <button type="button" onClick={() => setSheet('dims')} aria-label="욕실 치수" className={`${BTN} ${OFF} w-full`}>
                  <Icon name="ruler" />
                  <span className="text-[15px]">
                    {fmt(state.room.w)}×{fmt(state.room.d)}
                  </span>
                </button>
                <button type="button" onClick={() => setSheet('tile')} aria-label="타일" className={`${BTN} ${OFF} w-full`}>
                  <Icon name="tile" />
                  <span className="text-[15px]">{tileLabel(state.faces.back.tile)}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* 정면 화면 */}
      {face && (
        <div className="flex-1 min-h-0 flex flex-col px-4 pt-[max(8px,env(safe-area-inset-top))] pb-[max(12px,env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between gap-1.5">
            <button type="button" onClick={() => (no3d ? setSheet('dims') : setPicked(null))} aria-label={no3d ? '욕실 치수' : '3D로'} className={`${BTN} ${OFF} w-14`}>
              <Icon name={no3d ? 'ruler' : 'cube'} />
            </button>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => turn(-1)} aria-label="왼쪽 면" className="h-14 w-14 flex items-center justify-center touch-manipulation">
                <Icon name="prev" />
              </button>
              <div className="w-[64px] h-[44px] pointer-events-none" aria-hidden inert>
                <FaceMap value={face} onPick={pick} className="w-full h-full [&_button]:!rounded-[3px] [&_span]:!w-4 [&_span]:!h-[3px] [&_span]:!mb-[3px]" />
              </div>
              <button type="button" onClick={() => turn(1)} aria-label="오른쪽 면" className="h-14 w-14 flex items-center justify-center touch-manipulation">
                <Icon name="next" />
              </button>
            </div>
            <button type="button" onClick={() => setSheet('tile')} aria-label="타일" className={`${BTN} ${OFF} w-14`}>
              <Icon name="tile" />
            </button>
            <span className="sr-only" aria-live="polite">
              {FACE_NAME[face]}
            </span>
          </div>
          <div className="flex-1 min-h-0">{flatView}</div>
          {controls}
        </div>
      )}
      {sheetNode}
    </main>
  );
}
