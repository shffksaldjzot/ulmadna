'use client';

// 등급 단추(기본·중급·고급)
// 2026년 12월 22일: 근거 없는 "평당 60~120만원" 같은 가격대 문구를 뺐다.
//   등급을 누르면 등급을 따르는 선택(바닥재·방문·벽지·욕실 사양·상판·창호 등급)만 바뀐다.
//   어떤 선택으로 바뀌는지는 단가표(byGrade)에서 읽어 보여 준다. 사용자가 직접 고른 선택은 그대로 남는다.
import type { Grade } from '@/lib/calc-v2/types';
import { pricebook } from '@/lib/calc-v2/pricebook';

const LABELS: Record<Grade, string> = { basic: '기본', mid: '중급', premium: '고급' };
/** 등급 단추 아래에 예시로 보여 줄 묶음(바닥재·벽지·욕실)과 앞에 붙일 말 */
const EXAMPLE_GROUPS: [string, string][] = [['flooring', ''], ['wallpaper', ''], ['bathroom', '욕실 ']];

function examples(grade: Grade): string {
  return EXAMPLE_GROUPS.map(([id, prefix]) => {
    const c = pricebook.groups.find(g => g.id === id)?.choice;
    const optId = c?.byGrade?.[grade];
    const label = c?.options.find(o => o.id === optId)?.label;
    return label ? `${prefix}${label}` : null;
  })
    .filter(Boolean)
    .join(' · ');
}

interface GradeSelectorProps {
  value: Grade;
  onChange: (grade: Grade) => void;
}

export default function GradeSelector({ value, onChange }: GradeSelectorProps) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-brown mb-2">어떤 느낌으로 하고 싶으세요?</h3>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="등급">
        {(Object.keys(LABELS) as Grade[]).map(g => {
          const active = value === g;
          return (
            <button
              key={g}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(g)}
              // 활성 칩 채움은 강조색(accent) — 갈색은 글자 전용
              className={`px-2 py-3 rounded-lg text-center transition-all ${
                active ? 'bg-accent text-white shadow-md' : 'bg-white text-gray-700 border border-gray-200 hover:border-gold'
              }`}
            >
              <span className="block text-sm font-semibold">{LABELS[g]}</span>
              <span className={`block text-[10px] leading-snug mt-1 ${active ? 'text-white/75' : 'text-gray-400'}`}>{examples(g)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
