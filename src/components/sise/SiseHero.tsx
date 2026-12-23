'use client';

// 실제 견적 비교 — 위쪽 세 칸(2026-12-22)
//  1) 큰 숫자(가운데 값) + 건수 알약 + 범위 막대
//  2) 내 견적은 어디쯤?  — 넣은 금액은 이 화면(브라우저)에서만 계산한다. 서버로 보내지도, 저장하지도 않는다.
//     집계(GA)에는 "넣어 봤다"는 사실과 페이지 이름만 보낸다(금액은 보내지 않는다).
//  3) 금액대별 실제 건수 막대
import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import RangeBar from './RangeBar';
import SiseIcon from './SiseIcon';
import { position, won } from '@/lib/sise/data';
import { track } from '@/lib/analytics';

const n = (v: number) => v.toLocaleString('ko-KR');

export interface HeroProps {
  slug: string;
  h1: string;
  crumb: string;
  scope: string;
  note: string | null;
  updated: string;
  n: number;
  median: number;
  p10: number;
  p25: number;
  p75: number;
  p90: number;
  values: number[];
  hist: { lo: number | null; hi: number | null; n: number }[];
  /** 범위를 크게 벗어났을 때 "확인해 볼 것"(자료에서 고른 항목, 최대 3개) */
  checks: { label: string; detail: string | null }[];
}

export default function SiseHero(p: HeroProps) {
  const [text, setText] = useState('');
  const sent = useRef(false);
  const amount = Number(text.replace(/[^0-9]/g, ''));
  const valid = amount >= 10;
  const pos = valid ? position(p.values, amount) : null;
  const far = valid && (amount < p.p10 || amount > p.p90);
  const maxBin = useMemo(() => Math.max(...p.hist.map(b => b.n), 1), [p.hist]);
  const mineBin = valid
    ? p.hist.findIndex(b => (b.lo === null || amount >= b.lo) && (b.hi === null || amount < b.hi))
    : -1;

  const onChange = (raw: string) => {
    const digits = raw.replace(/[^0-9]/g, '').slice(0, 6);
    setText(digits ? Number(digits).toLocaleString('ko-KR') : '');
    if (!sent.current && Number(digits) >= 10) {
      sent.current = true;
      track('sise_my_estimate', { page: p.slug }); // 금액은 보내지 않는다
    }
  };

  return (
    <>
      {/* 1) 큰 숫자 */}
      <section className="bg-surface rounded-card border border-line p-5 lg:p-6">
        <nav aria-label="현재 위치" className="text-[12px] text-ink-2 flex items-center gap-1">
          <Link href="/sise" className="hover:text-accent">실제 견적 비교</Link>
          <span aria-hidden="true">›</span>
          <span>{p.crumb}</span>
        </nav>
        <h1 className="mt-1 text-[21px] lg:text-[24px] font-bold leading-snug text-ink">{p.h1}</h1>
        <p className="mt-1.5 text-[13px] leading-snug text-ink-2">
          {p.scope} · 공사 전 견적
          <span className="block">{p.note ? `${p.note} · ` : ''}부분 공사만 하면 조건이 다를 수 있어요</span>
        </p>

        <div className="mt-4 flex items-baseline gap-2 flex-wrap">
          <span className="text-[44px] lg:text-[52px] font-extrabold leading-none tracking-tight text-brown tabular-nums">
            {n(p.median)}
            <span className="text-[22px] font-bold ml-0.5">만원</span>
          </span>
          <span className="text-[13px] font-semibold text-ink-2">가운데 값 · 부가세 별도</span>
        </div>

        <Link
          href="/sise/about"
          className="mt-3 inline-flex items-center gap-2 h-9 px-3.5 rounded-chip bg-bg text-[13px] font-semibold text-ink hover:text-accent"
        >
          <SiseIcon name="doc" className="w-4 h-4 text-brown" />
          실제 견적서 {n(p.n)}건 기준 · {p.updated} 갱신
          <SiseIcon name="arrow" className="w-3.5 h-3.5 text-ink-2" />
        </Link>

        <div className="mt-5">
          <RangeBar p10={p.p10} p25={p.p25} median={p.median} p75={p.p75} p90={p.p90} mine={valid ? amount : null} />
        </div>
        <p className="mt-2 text-[14px] text-ink">
          견적의 절반이 <b className="font-bold tabular-nums">{n(p.p25)}~{won(p.p75)}</b> 사이
        </p>
      </section>

      {/* 2) 내 견적은 어디쯤? */}
      <section className="bg-surface rounded-card border border-line p-5 lg:p-6">
        <label htmlFor="sise-mine" className="block t-section text-ink">내 견적은 어디쯤?</label>
        <div className="mt-3 flex items-center h-12 rounded-xl border border-line bg-bg px-4 focus-within:border-accent">
          <input data-clarity-mask="true"
            id="sise-mine"
            inputMode="numeric"
            autoComplete="off"
            placeholder={n(p.median)}
            value={text}
            onChange={e => onChange(e.target.value)}
            className="flex-1 min-w-0 bg-transparent text-[18px] font-bold text-ink tabular-nums outline-none placeholder:text-ink-2/35 placeholder:font-medium"
          />
          <span className="text-[15px] font-semibold text-ink-2 flex-none">만원</span>
        </div>
        <div className="mt-3 min-h-[24px]" aria-live="polite">
          {pos ? (
            <p className="text-[15px] text-ink">
              비슷한 견적 100건 중 <b className="text-accent">위에서 {pos.topPercent}번째쯤</b>
            </p>
          ) : (
            <p className="flex items-center gap-1.5 text-[13px] text-ink-2">
              <SiseIcon name="lock" className="w-4 h-4" />
              이 화면에서만 계산 · 저장 안 함
            </p>
          )}
        </div>
        {far && p.checks.length > 0 && (
          <div className="mt-3 rounded-xl bg-bg p-4">
            <p className="text-[13px] font-bold text-ink">
              범위({n(p.p10)}~{won(p.p90)}) 밖 · 확인해 볼 것
            </p>
            <ul className="mt-2 flex flex-col gap-2">
              {p.checks.map(c => (
                <li key={c.label} className="flex items-center gap-2 text-[14px] text-ink">
                  <SiseIcon name="check" className="w-4 h-4 text-accent" />
                  <span className="flex-1">{c.label}</span>
                  {c.detail && <span className="text-[12px] text-ink-2 tabular-nums">{c.detail}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {/* 내 견적서 올려서 공정별로 비교(2026-12-22) — 물어보기 올리기 흐름을 그대로 쓴다 */}
        <Link
          href="/ask/new?report=1"
          onClick={() => track('sise_report_entry', { page: p.slug })}
          className="mt-4 flex items-center gap-3 h-12 px-4 rounded-xl border border-accent text-[15px] font-semibold text-accent hover:bg-accent/5"
        >
          <SiseIcon name="upload" className="w-5 h-5" />
          <span className="flex-1">견적서 올려서 공정별 비교</span>
          <SiseIcon name="arrow" className="w-4 h-4" />
        </Link>
      </section>

      {/* 3) 금액대별 실제 건수 */}
      <section className="bg-surface rounded-card border border-line p-5 lg:p-6">
        <div className="flex items-baseline justify-between">
          <h2 className="t-section text-ink">금액대별 견적 수</h2>
          <span className="text-[12px] text-ink-2">만원 · 건</span>
        </div>
        <div
          className="mt-4 flex items-end gap-1.5 h-[132px]"
          role="img"
          aria-label={`실제 견적서 ${p.n}건의 금액대별 건수. ${p.hist.map(b => `${b.lo === null ? '' : n(b.lo)}~${b.hi === null ? '' : n(b.hi)}만원 ${b.n}건`).join(', ')}`}
        >
          {p.hist.map((b, i) => {
            const mid = b.lo === null ? (b.hi ?? 0) - 1 : b.hi === null ? b.lo : (b.lo + b.hi) / 2;
            const half = mid >= p.p25 && mid <= p.p75;
            const mine = i === mineBin;
            return (
              <div key={i} className="flex-1 h-full flex flex-col justify-end items-center">
                <span className={`text-[11px] tabular-nums ${mine ? 'font-bold text-accent' : 'text-ink-2'}`}>{b.n}</span>
                <div
                  className={`w-full rounded-t-[4px] mt-0.5 ${mine ? 'bg-accent' : half ? 'bg-gold' : 'bg-gold/35'}`}
                  style={{ height: `${Math.max(3, (b.n / maxBin) * 100)}px` }}
                />
              </div>
            );
          })}
        </div>
        {/* 눈금: 막대 사이 경계 금액 */}
        <div className="relative h-5 mt-1.5 text-[11px] text-ink-2 tabular-nums border-t border-line">
          {p.hist.map((b, i) =>
            i === 0 && b.lo === null ? null : b.lo !== null ? (
              <span key={i} className={`absolute top-1 ${i === 0 ? '' : '-translate-x-1/2'}`} style={{ left: `${(i / p.hist.length) * 100}%` }}>
                {n(b.lo)}
              </span>
            ) : null,
          )}
          {p.hist[p.hist.length - 1].hi !== null && (
            <span className="absolute top-1 right-0">{n(p.hist[p.hist.length - 1].hi!)}</span>
          )}
        </div>
      </section>
    </>
  );
}
