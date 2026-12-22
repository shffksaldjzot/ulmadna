'use client';

import { useState, useRef, useEffect } from 'react';

// 평형 버튼: 사람들이 말하는 공급평 표기 + 전용 타입 병기.
// 정본 평당 단가가 공급평 기준이라 선택한 평수를 그대로 곱한다(전용평으로 곱하면 20~30% 낮게 나옴).
const PRESET_AREAS = [
  { pyeong: 18, label: '18평', sub: '소형', badge: null },
  { pyeong: 24, label: '24평', sub: '59타입', badge: null },
  { pyeong: 30, label: '30평', sub: '74타입', badge: null },
  { pyeong: 34, label: '34평', sub: '84타입', badge: '국평' },
  { pyeong: 40, label: '40평', sub: '99타입', badge: null },
  { pyeong: 45, label: '45평', sub: '114타입', badge: null },
];

// 직접입력 허용 범위(평)
const MIN_AREA = 10;
const MAX_AREA = 80;

interface AreaSelectorProps {
  value: number;
  onChange: (area: number) => void;
}

export default function AreaSelector({ value, onChange }: AreaSelectorProps) {
  const isPreset = PRESET_AREAS.some(a => a.pyeong === value);
  const [editing, setEditing] = useState(false);
  const [customValue, setCustomValue] = useState(value > 0 && !isPreset ? String(value) : '');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const handleCustomSubmit = () => {
    const v = parseInt(customValue) || 0;
    if (v >= MIN_AREA && v <= MAX_AREA) {
      onChange(v);
    }
    // 범위 밖(10평 미만 등)이면 조용히 무시하고 예전 값을 둔다
    setEditing(false);
  };

  // 숫자만, 두 자리까지, 80 넘는 값은 입력 자체를 받지 않는다(조용히 막음)
  const handleCustomChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 2);
    if (digits && Number(digits) > MAX_AREA) return;
    setCustomValue(digits);
  };

  const showCustom = !isPreset && value > 0;

  return (
    <div>
      <h3 className="text-sm font-semibold text-brown mb-2">어떤 평형에 사시나요?</h3>
      <div className="flex flex-wrap gap-2">
        {PRESET_AREAS.map(area => (
          <button
            key={area.pyeong}
            onClick={() => { setEditing(false); onChange(area.pyeong); }}
            // 활성 칩 채움은 강조색(accent) — 갈색은 글자 전용
            className={`relative px-3 py-2 rounded-lg text-center transition-all min-w-[70px]
              ${value === area.pyeong && !editing
                ? 'bg-accent text-white shadow-md'
                : 'bg-white text-gray-700 border border-gray-200 hover:border-gold'
              }`}
          >
            {area.badge && (
              <span className="absolute -top-2 -right-1 bg-gold text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full leading-none">
                {area.badge}
              </span>
            )}
            <div className="text-sm font-medium">{area.label}</div>
            <div className={`text-[10px] ${value === area.pyeong && !editing ? 'text-cream/70' : 'text-gray-400'}`}>
              {area.sub}
            </div>
          </button>
        ))}

        {/* 직접입력 — 2026-12-22 수리: 누르면 단추 자리(같은 줄·같은 크기)에 입력 칸이 겹쳐 뜬다.
            예전에는 단추보다 넓은 상자(min-w 85px·두꺼운 테두리)로 바뀌어 아랫줄로 떨어지고,
            type=number 기본 위아래 화살표가 좁은 칸을 차지해 숫자·안내 글자가 겹쳐 보였다.
            → 단추는 자리를 지키도록 그대로 두고(보이지 않게) 같은 크기 칸을 위에 겹친다. 화살표 없는 text + inputMode=numeric. */}
        <div className="relative min-w-[70px]">
          <button
            type="button"
            onClick={() => { setEditing(true); setCustomValue(showCustom ? String(value) : ''); }}
            tabIndex={editing ? -1 : 0}
            aria-hidden={editing || undefined}
            // 직접입력 활성 상태도 동일하게 강조색(accent) 채움
            className={`w-full h-full px-3 py-2 rounded-lg text-center transition-all
              ${editing ? 'invisible' : ''}
              ${showCustom
                ? 'bg-accent text-white shadow-md'
                : 'bg-white text-gray-700 border border-gray-200 hover:border-gold'
              }`}
          >
            <div className="text-sm font-medium whitespace-nowrap">{showCustom ? `${value}평` : '직접입력'}</div>
            {/* 둘째 줄: 고른 뒤엔 "공급평", 고르기 전엔 자리만 차지(다른 평형 단추와 높이를 맞춘다 — 줄이 넘어가 혼자 있을 때도) */}
            <div className={`text-[10px] ${showCustom ? 'text-cream/70' : 'invisible'}`} aria-hidden={!showCustom || undefined}>공급평</div>
          </button>
          {editing && (
            <label className="absolute inset-0 flex flex-col items-center justify-center rounded-lg border border-accent bg-white ring-2 ring-accent/20 cursor-text">
              <span className="flex items-baseline justify-center gap-0.5">
                <input
                  ref={inputRef}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  maxLength={2}
                  aria-label={`평형 직접입력(${MIN_AREA}~${MAX_AREA}평)`}
                  value={customValue}
                  onChange={e => handleCustomChange(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleCustomSubmit(); if (e.key === 'Escape') setEditing(false); }}
                  onBlur={handleCustomSubmit}
                  className="w-[2.2ch] p-0 text-sm font-semibold text-brown text-center outline-none bg-transparent tabular-nums"
                />
                <span className="text-[11px] text-gray-400">평</span>
              </span>
              <span className="text-[10px] text-gray-300 leading-tight tabular-nums">{MIN_AREA}~{MAX_AREA}</span>
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
