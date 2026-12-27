// ──────────────────────────────────────────────
// 결과 금액 바로 아래의 스위치 줄 — "무엇이 든 금액인지"와 끄고 켤 때의 차액을 한눈에
//
// 켜져 있으면 그 몫("60~78만원"), 꺼져 있으면 켤 때 붙는 금액("+69~114만원")을 보여 준다.
//
// 작성일: 2026년 12월 27일
// ──────────────────────────────────────────────

'use client';

import Toggle from '@/components/v1/Toggle';
import { formatManShort } from '@/lib/v1/money';

export interface CostSwitch {
  key: string;
  label: string;
  on: boolean;
  onChange: (v: boolean) => void;
  /** 이 스위치 몫(원). 아직 모르면 비운다 */
  amount?: { min: number; max: number };
}

export default function CostSwitches({ items }: { items: CostSwitch[] }) {
  return (
    <div className="flex flex-col border-t border-v1-line-2 mt-1">
      {items.map((s) => (
        <div key={s.key} className="min-h-12 flex items-center gap-3 border-b border-v1-line-2">
          <span className="flex-1 min-w-0 text-[15px] text-ink">{s.label}</span>
          {s.amount && s.amount.max > 0 && (
            <span className="flex-none text-[14px] text-ink-2 tabular-nums whitespace-nowrap">
              {s.on ? '' : '+'}
              {formatManShort(s.amount.min, s.amount.max)}
            </span>
          )}
          <Toggle checked={s.on} onChange={s.onChange} label={s.label} className="flex-none" />
        </div>
      ))}
    </div>
  );
}
