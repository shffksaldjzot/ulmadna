// 내 견적서 비교 리포트 — 물어보기 답변 위에 붙는 구역(2026-12-22)
// 숫자는 모두 src/lib/ask/report 가 자료(시세 자료·따로 적힌 줄 비율)로 계산한 값. 이 화면은 그리기만 한다.
// 표현: 범위 막대는 실제 견적 비교·계산기 결과 카드와 같다(연한 띠 10~90%, 진한 띠 절반 25~75%, 점 가운데 값).
// 평가 낱말(비싸다/싸다) 대신 "범위 위/안/아래"와 숫자로만 말한다.
import Link from 'next/link';
import RangeBar from '@/components/sise/RangeBar';
import SiseIcon from '@/components/sise/SiseIcon';
import NationalHouseSlot from '@/components/ads/NationalHouseSlot';
import type { Report, ReportRow, Zone } from '@/lib/ask/report/build';

const n = (v: number) => v.toLocaleString('ko-KR');

const ZONE_TEXT: Record<Zone, string> = { below: '범위 아래', in: '범위 안', above: '범위 위' };

function ZoneChip({ zone }: { zone: Zone }) {
  const out = zone !== 'in';
  return (
    <span className={`inline-flex items-center gap-0.5 h-6 px-2 rounded-full text-[12px] font-bold whitespace-nowrap ${out ? 'bg-accent text-white' : 'bg-bg text-ink-2'}`}>
      {zone === 'above' && <SiseIcon name="up" className="w-3.5 h-3.5" />}
      {zone === 'below' && <SiseIcon name="down" className="w-3.5 h-3.5" />}
      {ZONE_TEXT[zone]}
    </span>
  );
}

/** 공정 한 줄 막대 — 축은 그 공정의 10~90% 범위(내 금액이 밖이면 그만큼 늘림) */
function RowBar({ r }: { r: ReportRow }) {
  const lo = Math.min(r.p10, r.amount);
  const hi = Math.max(r.p90, r.amount);
  const pad = (hi - lo) * 0.06;
  const min = lo - pad;
  const max = hi + pad;
  const pct = (v: number) => ((v - min) / (max - min || 1)) * 100;
  const out = r.zone !== 'in';
  return (
    <div className="relative h-3" aria-hidden="true">
      <div className="absolute inset-y-[3px] rounded-full bg-gold/30" style={{ left: `${pct(r.p10)}%`, width: `${pct(r.p90) - pct(r.p10)}%` }} />
      <div className="absolute inset-y-[3px] rounded-full bg-gold" style={{ left: `${pct(r.p25)}%`, width: `${pct(r.p75) - pct(r.p25)}%` }} />
      <div
        className={`absolute top-1/2 w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ${out ? 'bg-accent' : 'bg-ink'}`}
        style={{ left: `${pct(r.amount)}%` }}
      />
    </div>
  );
}

const NEED_TEXT: Record<Report['needs'][number], string> = {
  pyeong: '평형을 알면 평형대 비교',
  band: '이 평형대 자료 30건 미만',
  lines: '줄별 금액을 못 읽음',
  detail: '줄이 공정 합계로 묶여 따로 적힌 항목은 비교 안 함',
};

const SKIP_TEXT = { 'partial-window': '부분 교체로 보여 비교 안 함', thin: '자료 30건 미만', mixed: '다른 공정과 한 줄에 적혀 비교 안 함' } as const;

const ASK_TEXT = {
  above: (l: string) => `${l}에 무엇이 들어 있나요`,
  below: (l: string) => `${l}에서 빠진 작업은 없나요`,
  missing: (l: string) => `${l}, 포함인가요`,
} as const;

export default function EstimateReport({ report: r }: { report: Report }) {
  const head = [r.pyeong ? `${r.pyeong}평` : null, r.full ? '집 전체' : '부분 공사'].filter(Boolean).join(' · ');
  const notes = [
    ...r.needs.map(k => NEED_TEXT[k]),
    ...r.skipped.map(s => `${s.label} · ${SKIP_TEXT[s.why]}`),
  ];

  return (
    <section aria-label="실제 견적과 비교" className="bg-surface rounded-card border border-line p-5 lg:p-6 break-keep">
      <div className="flex items-center gap-2">
        <SiseIcon name="chart" className="w-5 h-5 text-brown" />
        <h2 className="t-section text-ink flex-1">실제 견적과 비교</h2>
        <span className="text-[12px] font-semibold text-ink-2 whitespace-nowrap">{head} · 부가세 별도</span>
      </div>

      {/* ① 총액 위치 */}
      {r.total && (
        <div className="mt-4">
          <div className="flex items-baseline justify-between gap-3 flex-wrap">
            <p className="text-[15px] text-ink">
              {r.bandLabel} 집 전체 {n(r.total.n)}건 중 <b className="text-[20px] font-extrabold text-accent tabular-nums">위에서 {r.total.topPercent}번째쯤</b>
            </p>
            <ZoneChip zone={r.total.zone} />
          </div>
          <div className="mt-1">
            <RangeBar p10={r.total.p10} p25={r.total.p25} median={r.total.median} p75={r.total.p75} p90={r.total.p90} mine={r.total.amount} />
          </div>
          <p className="mt-1 text-[12px] text-ink-2 text-right tabular-nums">절반 {n(r.total.p25)}~{n(r.total.p75)} · 만원</p>
        </div>
      )}

      {/* ② 공정별 */}
      {r.rows.length > 0 && (
        <div className={r.total ? 'mt-5 pt-4 border-t border-line' : 'mt-4'}>
          <h3 className="text-[14px] font-bold text-ink">공정별</h3>
          <ul className="mt-1">
            {r.rows.map(row => {
              const out = row.zone !== 'in';
              const label = (
                <span className={`block text-[14px] leading-tight ${out ? 'font-bold text-ink' : 'text-ink'}`}>{row.label}</span>
              );
              return (
                <li key={row.item} className="grid grid-cols-[84px_1fr_64px] items-center gap-3 py-2.5 border-t border-line first:border-t-0">
                  <div>
                    {row.href ? (
                      <Link href={row.href} className="hover:text-accent">
                        {label}
                      </Link>
                    ) : (
                      label
                    )}
                    <span className="block text-[11px] text-ink-2 tabular-nums">
                      {n(row.p25)}~{n(row.p75)}
                    </span>
                  </div>
                  <RowBar r={row} />
                  <span className={`flex items-center justify-end gap-0.5 text-[15px] font-bold tabular-nums ${out ? 'text-accent' : 'text-ink'}`}>
                    {row.zone === 'above' && <SiseIcon name="up" className="w-3.5 h-3.5" />}
                    {row.zone === 'below' && <SiseIcon name="down" className="w-3.5 h-3.5" />}
                    {n(row.amount)}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-1 flex items-center justify-end gap-3 text-[11px] text-ink-2">
            <span className="inline-flex items-center gap-1">
              <span className="w-4 h-2 rounded-full bg-gold" />
              실제 견적 절반
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-ink" />이 견적
            </span>
            <span>만원</span>
          </p>
        </div>
      )}

      {/* ③ 따로 안 적힌 항목 */}
      {r.missing.length > 0 && (
        <div className="mt-5 pt-4 border-t border-line">
          <div className="flex items-center gap-x-3 gap-y-1 flex-wrap">
            <h3 className="text-[14px] font-bold text-ink whitespace-nowrap">따로 안 적힌 항목</h3>
            <span className="flex items-center gap-1 text-[12px] text-ink-2">
              <SiseIcon name="info" className="w-4 h-4" />
              안 적혔다고 빠진 건 아님 · 비슷한 견적에 따로 적힌 비율
            </span>
          </div>
          <ul className="mt-1">
            {r.missing.map(m => (
              <li key={m.key} className="grid grid-cols-[1fr_88px_44px] items-center gap-3 py-2.5 border-t border-line first:border-t-0">
                <span className="text-[14px] text-ink">{m.label}</span>
                <span className="relative h-2 rounded-full bg-bg" aria-hidden="true">
                  <span className="absolute inset-y-0 left-0 rounded-full bg-gold" style={{ width: `${m.rate}%` }} />
                </span>
                <span className="text-right text-[15px] font-bold text-ink tabular-nums">{m.rate}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* ④ 업체에 물어볼 것 */}
      {r.asks.length > 0 && (
        <div className="mt-5 pt-4 border-t border-line">
          <h3 className="text-[14px] font-bold text-ink">업체에 물어볼 것</h3>
          <ol className="mt-2 flex flex-col gap-2">
            {r.asks.map((a, i) => (
              <li key={`${a.kind}-${a.label}`} className="flex gap-3 rounded-xl bg-bg px-3.5 py-3">
                <span className="flex-none w-6 h-6 rounded-full bg-ink text-white text-[12px] font-bold flex items-center justify-center tabular-nums">{i + 1}</span>
                <span className="min-w-0">
                  <span className="block text-[14px] font-semibold text-ink">{ASK_TEXT[a.kind](a.label)}</span>
                  <span className="block mt-0.5 text-[12px] text-ink-2 tabular-nums">{a.facts}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* 모자란 것 · 견주지 못한 것 */}
      {notes.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-1.5">
          {notes.map(t => (
            <li key={t} className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-bg text-[12px] text-ink-2">
              <SiseIcon name="info" className="w-3.5 h-3.5" />
              {t}
            </li>
          ))}
        </ul>
      )}

      {/* ⑤ 이어지는 곳 */}
      <ul className="mt-4 border-t border-line">
        {r.links.map((l, i) => (
          <li key={l.href} className={i > 0 ? 'border-t border-line' : ''}>
            <Link href={l.href} className="flex items-center gap-3 min-h-[48px] text-[15px] text-ink hover:text-accent">
              <SiseIcon name={l.href === '/' ? 'calc' : 'doc'} className="w-5 h-5 text-brown" />
              <span className="flex-1">{l.label}</span>
              <SiseIcon name="arrow" className="w-4 h-4 text-ink-2" />
            </Link>
          </li>
        ))}
      </ul>
      <NationalHouseSlot place="report" wide className="mt-3! mb-0!" />
    </section>
  );
}
