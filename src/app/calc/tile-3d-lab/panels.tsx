// 욕실 타일 3D 시험판 — 치수 칸과 타일 칸. 휴대폰에서는 아래 시트, PC에서는 왼쪽 칸에 그대로 쓴다 (2026년 12월 27일)
'use client';

import { useState } from 'react';
import { dimRange, getDim, setDim, type DimKey, type Room, type Tile } from '@/lib/tile3d/layout';
import { TILE_COLORS } from './colors';
import { BTN, Icon, NumPad, OFF, ON, fmt } from './parts';

/** 숫자판 "다음"이 넘어가는 순서 */
const ORDER: DimKey[] = ['w', 'd', 'h', 'doorX', 'doorW', 'doorH', 'thickness'];
const DIM_NAME: Record<DimKey, string> = {
  w: '가로',
  d: '세로',
  h: '높이',
  doorX: '벽에서 문까지',
  doorW: '문 폭',
  doorH: '문 높이',
  thickness: '붙임 두께',
};
const DIM_ICON: Partial<Record<DimKey, 'height' | 'door' | 'layer' | 'horizontal' | 'vertical'>> = {
  w: 'horizontal',
  d: 'vertical',
  h: 'height',
  doorX: 'door',
  doorW: 'door',
  doorH: 'door',
  thickness: 'layer',
};

/** 욕실 형태 2가지 + 평면 그림 위 치수 + 숫자판 */
export function DimPanel({ room, onChange, onClose }: { room: Room; onChange: (r: Room) => void; onClose?: () => void }) {
  // PC(onClose 없음)에서는 치수를 눌렀을 때만 숫자판이 열린다
  const [active, setActive] = useState<DimKey | null>(onClose ? 'w' : null);

  const chip = (key: DimKey, cls = '', icon?: 'height' | 'layer') => (
    <button
      type="button"
      onClick={() => setActive(key)}
      aria-label={`${DIM_NAME[key]} ${getDim(room, key)}mm`}
      aria-pressed={active === key}
      data-dim={key}
      className={`h-12 px-3 min-w-[68px] rounded-xl border flex items-center justify-center gap-1 text-[17px] font-bold tabular-nums touch-manipulation ${
        active === key ? 'bg-accent border-accent text-white' : 'bg-surface border-line text-ink'
      } ${cls}`}
    >
      {icon && <Icon name={icon} size={20} />}
      {fmt(getDim(room, key))}
    </button>
  );

  // 평면 그림 — 실제 비율로, 140×110 안에
  const k = Math.min(140 / room.w, 110 / room.d);
  const [pw, pd] = [room.w * k, room.d * k];
  const [dx, dw] = [room.door.x * k, room.door.w * k];
  const swing = Math.min(dw, pd);
  const next = () => {
    const i = active ? ORDER.indexOf(active) : -1;
    if (i < ORDER.length - 1) setActive(ORDER[i + 1]);
    else {
      setActive(null);
      onClose?.();
    }
  };

  return (
    <div>
      <div className="grid grid-cols-2 gap-1.5 mb-2">
        {[false, true].map((tub) => (
          <button
            key={String(tub)}
            type="button"
            aria-label={tub ? '욕조 있는 욕실' : '빈 욕실'}
            aria-pressed={room.tub === tub}
            onClick={() => onChange({ ...room, tub })}
            className={`${BTN} ${room.tub === tub ? ON : OFF}`}
          >
            <svg width="54" height="38" viewBox="0 0 54 38" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M8 36H2V2h50v34H24" />
              <path d="M8 36V22a14 14 0 0114 14" strokeWidth="1.2" />
              {tub && <path d="M35 5h14v28H35zM38 9a4 4 0 018 0v17a4 4 0 01-8 0z" strokeWidth="1.5" />}
            </svg>
          </button>
        ))}
      </div>

      <div className="flex flex-col items-center gap-1.5">
        <div className="flex items-center gap-1.5">
          {chip('w')}
          {chip('thickness', '', 'layer')}
        </div>
        <div className="flex items-center gap-2">
          {chip('h', '', 'height')}
          <svg width={pw + 8} height={pd + 8} viewBox={`-4 -4 ${pw + 8} ${pd + 8}`} aria-hidden className="flex-none">
            <rect x="0" y="0" width={pw} height={pd} fill="#fff" stroke="#2A2018" strokeWidth="5" />
            <path d={`M${dx} ${pd}h${dw}`} stroke="#fff" strokeWidth="6" />
            <path d={`M${dx} ${pd}V${pd - swing}A${swing} ${swing} 0 01${dx + swing} ${pd}`} fill="none" stroke="#A08A72" strokeWidth="1.5" />
            {room.tub && <rect x={pw - Math.min(750, room.w * 0.6) * k} y="3" width={Math.min(750, room.w * 0.6) * k - 3} height={Math.min(1600, room.d) * k - 6} rx="6" fill="#E6EBEE" stroke="#9AA7AE" />}
          </svg>
          {chip('d')}
        </div>
        <div className="flex items-center gap-1.5">
          <Icon name="door" />
          {chip('doorX')}
          {chip('doorW')}
          {chip('doorH', '', 'height')}
        </div>
      </div>

      {active && (
        <NumPad
          key={active}
          icon={DIM_ICON[active]}
          value={getDim(room, active)}
          range={dimRange(room, active)}
          onChange={(v) => onChange(setDim(room, active, v))}
          onNext={next}
          last={active === 'thickness'}
        />
      )}
    </div>
  );
}

const SIZES: [number, number][] = [
  [600, 300],
  [600, 600],
  [600, 1200],
  [300, 300],
  [200, 200],
  [100, 100],
];
const JOINTS = [1.5, 2, 3, 5];

export type Target = 'face' | 'walls' | 'floor';

/** 바꿀 면 · 크기 · 색 · 줄눈 */
export function TilePanel({ targets, target, onTarget, tile, onTile, joint, onJoint }: {
  targets: Target[];
  target: Target;
  onTarget: (t: Target) => void;
  tile: Tile;
  onTile: (t: Tile) => void;
  joint: number;
  onJoint: (j: number) => void;
}) {
  // 상자 표기(600)와 실제(598)가 다를 때 직접 넣는 칸
  const [edit, setEdit] = useState<'w' | 'h' | null>(null);
  const same = (w: number, h: number) => (tile.w === w && tile.h === h) || (tile.w === h && tile.h === w);

  return (
    <div className="flex flex-col gap-3">
      {targets.length > 1 && (
        <div className="grid grid-cols-2 gap-1.5">
          {targets.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onTarget(t)}
              aria-pressed={t === target}
              aria-label={{ face: '이 벽만', walls: '벽 네 면', floor: '바닥' }[t]}
              className={`${BTN} ${t === target ? ON : OFF}`}
            >
              <Icon name={t === 'face' ? 'wall' : t} size={30} />
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-3 gap-1.5">
        {SIZES.map(([w, h]) => {
          const s = 20 / Math.max(w, h, 500);
          return (
            <button
              key={`${w}x${h}`}
              type="button"
              onClick={() => {
                setEdit(null);
                onTile({ ...tile, w, h });
              }}
              aria-pressed={same(w, h)}
              aria-label={`${w}×${h}`}
              className={`${BTN} !gap-1 !text-[14px] ${same(w, h) ? ON : OFF}`}
            >
              <i className="border-[1.5px] border-current flex-none" style={{ width: w * s, height: h * s }} />
              {w}×{h}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr_56px] gap-1.5 items-center">
        {(['w', 'h'] as const).map((key, i) => (
          <span key={key} className="contents">
            {i === 1 && <span className="text-ink-2 font-bold">×</span>}
            <button
              type="button"
              onClick={() => setEdit(edit === key ? null : key)}
              aria-pressed={edit === key}
              aria-label={`타일 ${key === 'w' ? '가로' : '세로'} ${tile[key]}mm`}
              className={`${BTN} ${edit === key ? 'bg-accent border-accent text-white' : OFF}`}
            >
              {fmt(tile[key])}
            </button>
          </span>
        ))}
        <button type="button" onClick={() => onTile({ ...tile, w: tile.h, h: tile.w })} aria-label="가로세로 돌리기" className={`${BTN} ${OFF}`}>
          <Icon name="rotate" />
        </button>
      </div>
      {edit && (
        <NumPad key={edit} value={tile[edit]} range={[45, 1800]} onChange={(v) => onTile({ ...tile, [edit]: v })} onNext={() => setEdit(edit === 'w' ? 'h' : null)} last={edit === 'h'} />
      )}

      <div className="grid grid-cols-6 gap-1.5">
        {TILE_COLORS.map((c, i) => (
          <button
            key={c}
            type="button"
            onClick={() => onTile({ ...tile, color: c })}
            aria-label={`타일 색 ${i + 1}`}
            aria-pressed={tile.color === c}
            className={`h-14 rounded-2xl border touch-manipulation ${tile.color === c ? 'border-accent ring-2 ring-accent' : 'border-line'}`}
            style={{ background: c }}
          />
        ))}
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {JOINTS.map((j) => (
          <button key={j} type="button" onClick={() => onJoint(j)} aria-pressed={joint === j} aria-label={`줄눈 ${j}mm`} className={`${BTN} ${joint === j ? ON : OFF}`}>
            {/* 타일 두 장 사이 틈으로 줄눈 폭을 보여 준다 */}
            <span className="flex" style={{ gap: j * 1.4 }} aria-hidden>
              <i className="w-2.5 h-6 bg-[#CDBEA8]" />
              <i className="w-2.5 h-6 bg-[#CDBEA8]" />
            </span>
            {j}
          </button>
        ))}
      </div>
    </div>
  );
}
