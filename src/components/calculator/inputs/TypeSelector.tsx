'use client';

import type { HousingType } from '@/types/calculator';

// 2026-12-22: 세 단추(10년 미만 / 10~20년 / 20년 이상) → 두 단추. 연식은 금액을 깎지 않고 처음에 켜지는 묶음만 정하는데,
//   10~20년과 20년 이상은 켜지는 묶음이 똑같았다. 보조 글은 실제 동작(처음에 켜지는 묶음)에 맞춘다.
//   값 이름은 그대로 under10 / over20(예전 ten20 저장분은 over20 으로 열린다 — calc-v2/migrate.ts normalizeHousing).
const OPTIONS: { value: HousingType; label: string; desc: string }[] = [
  { value: 'under10', label: '10년 미만', desc: '철거·창호·설비 빼고' },
  { value: 'over20', label: '10년 이상', desc: '철거·창호·설비 포함' },
];

interface TypeSelectorProps {
  value: HousingType;
  onChange: (type: HousingType) => void;
}

export default function TypeSelector({ value, onChange }: TypeSelectorProps) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-brown mb-2">우리 집 연식이 어떻게 되나요?</h3>
      {/* 평형 단추 줄과 같은 모양(높이·둥근 모서리·가운데 정렬) */}
      <div className="flex flex-wrap gap-2">
        {OPTIONS.map(opt => (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            // 활성 칩 채움은 강조색(accent) — 갈색은 글자 전용
            className={`px-3 py-2 rounded-lg text-center transition-all min-w-[70px]
              ${value === opt.value
                ? 'bg-accent text-white shadow-md'
                : 'bg-white text-gray-700 border border-gray-200 hover:border-gold'
              }`}
          >
            <div className="text-sm font-medium">{opt.label}</div>
            <div className={`text-[10px] ${value === opt.value ? 'text-cream/70' : 'text-gray-400'}`}>
              {opt.desc}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
