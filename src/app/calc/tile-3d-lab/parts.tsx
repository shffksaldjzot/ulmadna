// 욕실 타일 3D 시험판 — 작은 부품: 아이콘, 면 고르기 그림, 숫자판, 합계 줄 (2026년 12월 27일)
'use client';

import { useEffect, useRef, useState } from 'react';
import type { FaceId } from '@/lib/tile3d/layout';
import { LEVEL_COLOR, cutColor } from './colors';

/** 큰 단추 공통 — 높이 56px(장갑 낀 손), 테두리로 고른 상태를 알린다 */
export const BTN = 'h-14 rounded-2xl border flex items-center justify-center gap-2 text-[17px] font-bold tabular-nums select-none touch-manipulation';
export const OFF = 'bg-surface border-line text-ink active:bg-v1-card-soft';
export const ON = 'bg-[#FBEDE6] border-accent text-ink ring-1 ring-accent';

export const fmt = (n: number) => (Math.round(n * 10) / 10).toLocaleString('ko-KR');

export const FACE_NAME: Record<FaceId, string> = { back: '안쪽 벽', right: '오른쪽 벽', front: '문 쪽 벽', left: '왼쪽 벽', floor: '바닥' };

const PATHS = {
  cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
  home: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z',
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  back: 'M9 5h11v14H9l-6-7zM12.5 9.5l5 5M17.5 9.5l-5 5',
  height: 'M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4',
  tile: 'M4 4h16v16H4zM4 12h16M12 4v16',
  ruler: 'M4 8h16v8H4zM8 8v3M12 8v4M16 8v3',
  rotate: 'M4 14h9v6H4zM15 4h5v9M8 9a7 7 0 016-4M14 2.5V7.5',
  horizontal: 'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4',
  vertical: 'M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4',
  walls: 'M3 7l5-3v13l-5 3zM8 4h8v13H8zM16 4l5 3v13l-5-3z',
  floor: 'M7 8h10l4 9H3zM12 8v9M5 12.5h14',
  wall: 'M5 4h14v16H5zM5 9.3h14M5 14.6h14M12 4v5.3M9 9.3v5.3M15 9.3v5.3M12 14.6V20',
  door: 'M6 21V3h12v18M3 21h18M14.5 12v1',
  layer: 'M5 4h6v16H5zM14 4v16M19 12h-3M17.5 10l-2 2 2 2',
} as const;

export function Icon({ name, size = 26 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="flex-none">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** 위에서 본 욕실 — 다섯 면을 눌러 고른다. 아래쪽이 문 있는 벽 */
export function FaceMap({ value, onPick, className }: { value: FaceId | null; onPick: (id: FaceId) => void; className?: string }) {
  const zones: [FaceId, string][] = [
    ['back', 'left-0 right-0 top-0 h-[28%]'],
    ['left', 'left-0 top-[32%] bottom-[32%] w-[24%]'],
    ['floor', 'left-[27%] right-[27%] top-[32%] bottom-[32%]'],
    ['right', 'right-0 top-[32%] bottom-[32%] w-[24%]'],
    ['front', 'left-0 right-0 bottom-0 h-[28%]'],
  ];
  return (
    <div className={`relative ${className ?? ''}`} role="group" aria-label="면 고르기">
      {zones.map(([id, pos]) => (
        <button
          key={id}
          type="button"
          aria-label={FACE_NAME[id]}
          aria-pressed={value === id}
          onClick={() => onPick(id)}
          className={`absolute ${pos} rounded-lg touch-manipulation flex items-end justify-center ${value === id ? 'bg-accent' : 'bg-[#E3D8C6] active:bg-[#D3C4AC]'}`}
        >
          {/* 문이 있는 벽 표시 */}
          {id === 'front' && <span className={`w-9 h-1.5 mb-1.5 rounded-sm ${value === id ? 'bg-white' : 'bg-ink-2'}`} />}
        </button>
      ))}
    </div>
  );
}

/** mm 숫자판. 범위 안의 값이면 누르는 즉시 반영하고, 벗어나면 빨간 숫자와 범위만 보여 준다 */
export function NumPad({ icon, value, range, onChange, onNext, last }: {
  icon?: keyof typeof PATHS;
  value: number;
  range: [number, number];
  onChange: (v: number) => void;
  onNext: () => void;
  /** 마지막 칸이면 화살표 대신 체크 */
  last?: boolean;
}) {
  // 처음 누르는 숫자는 있던 값을 지우고 새로 쓴다(null = 아직 안 누름)
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? String(value);
  const ok = text !== '' && Number(text) >= range[0] && Number(text) <= range[1];

  const press = (k: string) => {
    if (k === 'enter') return onNext();
    const next = k === 'del' ? text.slice(0, -1) : ((draft ?? '') + k).replace(/^0+(?=\d)/, '').slice(0, 4);
    setDraft(next);
    if (next !== '' && Number(next) >= range[0] && Number(next) <= range[1]) onChange(Number(next));
  };
  // PC 에서는 자판으로도 넣는다
  const pressRef = useRef(press);
  useEffect(() => {
    pressRef.current = press;
  });
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const k = /^\d$/.test(e.key) ? e.key : e.key === 'Backspace' ? 'del' : e.key === 'Enter' ? 'enter' : null;
      if (!k || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      pressRef.current(k);
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);

  return (
    <div data-pad>
      <div className="h-12 flex items-center justify-center gap-2" aria-live="polite">
        {icon && <Icon name={icon} />}
        <span className={`text-[28px] font-extrabold tabular-nums ${ok ? 'text-ink' : 'text-danger'}`}>{text === '' ? '–' : fmt(Number(text))}</span>
        {!ok && <span className="t-sub text-danger tabular-nums">{fmt(range[0])}–{fmt(range[1])}</span>}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'del'].map((k) => (
          <button key={k} type="button" onClick={() => press(k)} aria-label={k === 'del' ? '지우기' : k} className={`${BTN} ${OFF} !text-[22px]`}>
            {k === 'del' ? <Icon name="back" /> : k}
          </button>
        ))}
      </div>
      <button type="button" onClick={onNext} aria-label={last ? '끝' : '다음 치수'} className={`${BTN} w-full mt-1.5 bg-accent border-accent text-white active:bg-accent-press`}>
        <Icon name={last ? 'check' : 'next'} />
      </button>
    </div>
  );
}

/** 온장·자른 장·얇은 조각 수와 장수·면적 한 줄 */
export function CountRow({ icon, color, full, cut, warn, bad, area, size }: {
  icon: 'walls' | 'wall' | 'floor';
  color: string;
  full: number;
  cut: number;
  warn: number;
  bad: number;
  area: number;
  /** 타일이 여러 종류일 때만 크기를 붙인다 */
  size?: string;
}) {
  const chip = (label: string, n: number, bg: string, hatch = false) => (
    <span className="flex items-center gap-1" title={label} aria-label={`${label} ${n}장`}>
      <i
        className="w-4 h-4 rounded-[4px] border border-[#B8A996] flex-none"
        style={{ background: hatch ? `repeating-linear-gradient(135deg, ${bg} 0 3px, #F6CFCB 3px 5px)` : bg }}
      />
      {n}
    </span>
  );
  return (
    <div className="min-h-8 flex flex-wrap items-center gap-x-2 text-[14px] sm:text-[15px] font-bold tabular-nums text-ink whitespace-nowrap" data-count={icon}>
      <Icon name={icon} size={20} />
      {size && <span className="t-sub text-ink-2">{size}</span>}
      {chip('온장', full, color)}
      {chip('자른 장', cut - warn - bad, cutColor(color))}
      {warn > 0 && chip('반 장보다 좁음', warn, LEVEL_COLOR[1])}
      {bad > 0 && chip('3분의 1 이하', bad, LEVEL_COLOR[2], true)}
      <span className="ml-auto">
        {full + cut}장 <span className="text-ink-2 font-semibold ml-1">{area.toFixed(1)}㎡</span>
      </span>
    </div>
  );
}
