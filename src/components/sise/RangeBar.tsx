// 범위 막대 — 계산기 2판 결과 카드(RangeBand)와 같은 표현: 연한 띠 = 10~90%, 진한 띠 = 절반(25~75%), 점 = 가운데 값.
// mine 을 주면 막대 위에 "내 견적" 표시를 찍는다(범위 밖이면 막대를 그만큼 늘려 그린다). (2026-12-22)

const n = (v: number) => v.toLocaleString('ko-KR');

interface Props {
  p10: number;
  p25: number;
  median: number;
  p75: number;
  p90: number;
  mine?: number | null;
  /** 작은 박스(블로그 글 안)에서는 눈금 글자를 줄인다 */
  compact?: boolean;
}

export default function RangeBar({ p10, p25, median, p75, p90, mine, compact = false }: Props) {
  const has = typeof mine === 'number' && mine > 0;
  const lo = has ? Math.min(p10, mine!) : p10;
  const hi = has ? Math.max(p90, mine!) : p90;
  const pad = has && (mine! < p10 || mine! > p90) ? (hi - lo) * 0.04 : 0;
  const min = lo - pad;
  const max = hi + pad;
  const pct = (v: number) => ((v - min) / (max - min || 1)) * 100;
  const tick = compact ? 'text-[12px]' : 'text-[13px]';

  return (
    <div className={has ? 'pt-8' : ''}>
      <div className="relative h-4">
        <div className="absolute top-[3px] h-2.5 rounded-full bg-gold/35" style={{ left: `${pct(p10)}%`, width: `${pct(p90) - pct(p10)}%` }} />
        <div className="absolute top-[3px] h-2.5 rounded-full bg-gold" style={{ left: `${pct(p25)}%`, width: `${pct(p75) - pct(p25)}%` }} />
        <div
          className="absolute top-2 w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent border-[3px] border-white shadow"
          style={{ left: `${pct(median)}%` }}
        />
        {has && (
          <div className="absolute bottom-[3px] -translate-x-1/2 flex flex-col items-center" style={{ left: `${pct(mine!)}%` }}>
            <span className="h-6 px-2 rounded-full bg-ink text-white text-[12px] font-bold flex items-center whitespace-nowrap tabular-nums">{n(mine!)}</span>
            <span className="w-0.5 h-[18px] bg-ink" />
          </div>
        )}
      </div>
      <div className={`relative h-5 mt-1.5 ${tick} tabular-nums text-ink-2`}>
        <span className="absolute whitespace-nowrap" style={{ left: `${pct(p10)}%` }}>{n(p10)}</span>
        <span className="absolute whitespace-nowrap -translate-x-1/2 font-bold text-accent" style={{ left: `${pct(median)}%` }}>{n(median)}</span>
        <span className="absolute whitespace-nowrap -translate-x-full" style={{ left: `${pct(p90)}%` }}>{n(p90)}</span>
      </div>
    </div>
  );
}
