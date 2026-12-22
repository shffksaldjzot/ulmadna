'use client';

// 예상 금액 범위 띠 — 집 전체 공사 상태일 때만 보인다.
// 띠 = 검증 견적 약 절반이 든 범위(계산값 × 실제÷계산값의 25%~75% 지점), 점 = 계산값.
// 금액 축(선형)이고 띠 양 끝 금액을 그 자리에 적는다. "적정가"·"최저/최고"라는 말은 쓰지 않는다.
interface RangeBandProps {
  /** 계산값(원) */
  total: number;
  range: { low: number; high: number };
}

const man = (v: number) => Math.round(v / 10000).toLocaleString('ko-KR');

export default function RangeBand({ total, range }: RangeBandProps) {
  const span = range.high - range.low;
  const min = Math.min(range.low, total) - span * 0.12;
  const max = Math.max(range.high, total) + span * 0.12;
  const pct = (v: number) => ((v - min) / (max - min)) * 100;

  return (
    <div className="mt-4">
      <div className="relative h-[42px]">
        <div className="absolute left-0 right-0 top-1 h-2.5 rounded-full bg-gray-100" />
        <div className="absolute top-1 h-2.5 rounded-full bg-gold/70" style={{ left: `${pct(range.low)}%`, width: `${pct(range.high) - pct(range.low)}%` }} />
        <div
          className="absolute top-[9px] w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent border-[3px] border-white shadow"
          style={{ left: `${pct(total)}%` }}
          aria-label={`계산값 ${man(total)}만원`}
        />
        <span className="absolute top-[22px] -translate-x-1/2 text-[11px] text-gray-500 tabular-nums" style={{ left: `${pct(range.low)}%` }}>{man(range.low)}</span>
        <span className="absolute top-[22px] -translate-x-1/2 text-[11px] text-gray-500 tabular-nums" style={{ left: `${pct(range.high)}%` }}>{man(range.high)}</span>
      </div>
      <p className="text-xs text-gray-500 leading-relaxed">
        검증 견적 약 절반이 이 범위 · 4건 중 1건은 {man(range.high)}만원보다 높았어요
      </p>
    </div>
  );
}
