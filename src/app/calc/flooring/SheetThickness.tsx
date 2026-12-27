// ──────────────────────────────────────────────
// 바닥재 계산기 — 장판 두께를 단면 그림으로 고르기
//
// 한 칸 = 단면 그림(위 무늬층 + 아래 쿠션층, 높이가 두께에 비례) + 두께 + 그 두께의 우리 집 총액(만원).
// 처음엔 네 두께만 보이고, 끝의 점 세 개를 누르면 나머지도 펼쳐진다.
//
// 작성일: 2026년 12월 27일
// ──────────────────────────────────────────────

'use client';

import { useState } from 'react';
import ChipGroup from '@/components/v1/ChipGroup';
import { toMan } from '@/lib/v1/money';

export interface SheetThicknessProps {
  /** 두께마다의 총액(원), 얇은 순 */
  options: { mm: number; min: number; max: number }[];
  /** 지금 골라진 두께. 없으면 아무 칸도 표시하지 않는다 */
  value: number | undefined;
  onChange: (mm: number) => void;
  /** 다시 계산하는 중이면 흐리게 */
  dim: boolean;
}

/** 처음에 보이는 두께 */
const MAIN_MM = [1.8, 2.2, 3.2, 5];

/** 그림 배율 — 1mm를 화면 몇 px로 그릴지 */
const PX_PER_MM = 5.6;

/** "193~225" */
function shortRange(min: number, max: number): string {
  const [a, b] = [toMan(min).toLocaleString('ko-KR'), toMan(max).toLocaleString('ko-KR')];
  return a === b ? a : `${a}~${b}`;
}

export default function SheetThickness({ options, value, onChange, dim }: SheetThicknessProps) {
  const [opened, setOpened] = useState(false);
  const main = options.filter((o) => MAIN_MM.includes(o.mm));
  // 접힌 네 칸에 없는 두께가 골라져 있으면(제품을 골랐을 때 등) 펼쳐서 보여 준다
  const showAll = opened || main.length === 0 || (value !== undefined && !main.some((o) => o.mm === value));
  const list = showAll ? options : main;

  return (
    <div className={`flex gap-1.5 transition-opacity ${dim ? 'opacity-60' : ''}`}>
      <ChipGroup role="radiogroup" ariaLabel="장판 두께" className="flex-1 min-w-0 grid grid-cols-4 gap-1.5">
        {list.map((o) => {
          const selected = o.mm === value;
          return (
            <button
              key={o.mm}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${o.mm.toFixed(1)}T ${shortRange(o.min, o.max)}만원`}
              onClick={() => onChange(o.mm)}
              className={`min-w-0 h-[88px] rounded-[8px] border bg-surface flex flex-col items-center justify-end pb-2 ${
                selected ? 'border-accent shadow-[inset_0_0_0_1px_var(--accent)]' : 'border-line'
              }`}
            >
              {/* 단면 — 위 무늬층은 얇게 고정, 전체 높이가 두께를 나타낸다 */}
              <span
                aria-hidden="true"
                className="w-3/5 bg-gold/60 border-t-[3px] border-brown/70 rounded-[2px] mb-1.5"
                style={{ height: o.mm * PX_PER_MM }}
              />
              <span className="text-[14px] font-bold text-ink tabular-nums leading-[1.3]">{o.mm.toFixed(1)}T</span>
              <span className="text-[12px] text-ink-2 tabular-nums tracking-[-0.02em] leading-[1.3] whitespace-nowrap">
                {shortRange(o.min, o.max)}
              </span>
            </button>
          );
        })}
      </ChipGroup>
      {!showAll && options.length > main.length && (
        <button
          type="button"
          aria-label="다른 두께"
          onClick={() => setOpened(true)}
          className="flex-none w-7 h-[88px] rounded-[8px] border border-line bg-surface text-ink-2 flex items-center justify-center"
        >
          <svg width="4" height="18" viewBox="0 0 4 18" fill="currentColor" aria-hidden="true">
            <circle cx="2" cy="2" r="2" />
            <circle cx="2" cy="9" r="2" />
            <circle cx="2" cy="16" r="2" />
          </svg>
        </button>
      )}
    </div>
  );
}
