'use client';

// 인테리어 시세 — 분포 그림 + "내 견적 넣어 보기" (2026년 12월 22일)
//
// 견적들이 어느 금액대에 몰려 있는지 막대로 보여 주고, 금액을 넣으면 그림 위에 내 위치를 찍는다.
// 넣은 금액은 서버로 보내지 않는다 — 이 화면(브라우저) 안에서만 계산한다.
// 집계(GA)에는 "넣어 봤다"는 사실과 페이지 이름만 보낸다(금액은 보내지 않는다).

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { makeBins, position, won } from '@/lib/sise/data';
import { track } from '@/lib/analytics';

interface Props {
  slug: string;
  values: number[];
  median: number;
  p25: number;
  p75: number;
  p10: number;
  p90: number;
}

export default function MyEstimate({ slug, values, median, p25, p75, p10, p90 }: Props) {
  const [text, setText] = useState('');
  const sent = useRef(false);
  const bins = useMemo(() => makeBins(values), [values]);
  const max = Math.max(...bins.map(b => b.count), 1);
  const lo = bins[0]?.from ?? 0;
  const hi = bins[bins.length - 1]?.to ?? 1;
  /** 금액 → 그림의 가로 위치(%) — 그림 밖 금액은 양 끝에 붙인다 */
  const x = (v: number) => Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100));

  const amount = Number(text.replace(/[^0-9]/g, ''));
  const valid = amount >= 10 && amount <= 99999;
  const pos = valid ? position(values, amount) : null;
  const far = valid && (amount < p10 || amount > p90);

  const onChange = (raw: string) => {
    const digits = raw.replace(/[^0-9]/g, '').slice(0, 5);
    setText(digits ? Number(digits).toLocaleString('ko-KR') : '');
    if (!sent.current && Number(digits) >= 10) {
      sent.current = true;
      track('sise_my_estimate', { page: slug }); // 금액은 보내지 않는다
    }
  };

  return (
    <section aria-label="견적 분포와 내 견적 위치" className="bg-surface rounded-card border border-line p-5">
      {/* 내 견적 넣어 보기 */}
      <label htmlFor="sise-mine" className="block text-[15px] font-bold text-ink">내 견적 넣어 보기</label>
      <div className="mt-2 flex items-center gap-2">
        <div className="flex items-center flex-1 h-12 rounded-xl border border-line bg-bg px-4 focus-within:border-accent">
          <input
            id="sise-mine"
            inputMode="numeric"
            autoComplete="off"
            placeholder={median.toLocaleString('ko-KR')}
            value={text}
            onChange={e => onChange(e.target.value)}
            className="flex-1 min-w-0 bg-transparent text-[18px] font-bold text-ink tabular-nums outline-none placeholder:text-ink-2/30 placeholder:font-medium"
          />
          <span className="text-[15px] text-ink-2 flex-none">만원</span>
        </div>
      </div>

      {/* 결과 한 줄 — 넣기 전에는 자리를 비워 두지 않고 안내만 */}
      <p className="mt-3 min-h-[44px] text-[15px] leading-snug text-ink" aria-live="polite">
        {pos ? (
          <>
            실제 견적 {values.length}건 중 <b className="text-accent">위에서 {pos.topPercent}%쯤</b>이에요.
            <span className="block text-[13px] text-ink-2">{pos.below}건이 이보다 낮고 {pos.above}건이 높았어요.</span>
          </>
        ) : (
          <span className="text-[13px] text-ink-2">금액은 이 화면에서만 계산하고 어디에도 보내지 않아요.</span>
        )}
      </p>

      {/* 분포 그림: 막대 = 그 금액대의 견적 수 */}
      <div className="mt-2">
        <div className="relative h-[120px]" role="img" aria-label={`견적 ${values.length}건의 금액 분포. 가운데 값 ${won(median)}, 절반은 ${won(p25)}에서 ${won(p75)} 사이.`}>
          <div className="absolute inset-0 flex items-end gap-[2px]">
            {bins.map(b => {
              const mid = (b.from + b.to) / 2;
              const inHalf = mid >= p25 && mid <= p75;
              return (
                <div
                  key={b.from}
                  className={`flex-1 rounded-t-[3px] ${inHalf ? 'bg-gold' : 'bg-gold/30'}`}
                  style={{ height: `${Math.max(2, (b.count / max) * 100)}%` }}
                  title={`${b.from.toLocaleString('ko-KR')}~${b.to.toLocaleString('ko-KR')}만원 · ${b.count}건`}
                />
              );
            })}
          </div>
          {/* 가운데 값 선 */}
          <div className="absolute top-0 bottom-0 w-px bg-ink/40" style={{ left: `${x(median)}%` }} />
          {/* 내 위치 */}
          {valid && (
            <div className="absolute top-0 bottom-0 flex flex-col items-center -translate-x-1/2" style={{ left: `${x(amount)}%` }}>
              <span className="px-2 h-6 rounded-full bg-accent text-white text-[12px] font-bold flex items-center whitespace-nowrap">내 견적</span>
              <span className="flex-1 w-[2px] bg-accent" />
            </div>
          )}
        </div>
        {/* 눈금: 왼쪽 끝 · 가운데 값 · 오른쪽 끝 */}
        <div className="relative h-5 mt-1 text-[12px] text-ink-2 tabular-nums">
          <span className="absolute left-0">{lo.toLocaleString('ko-KR')}</span>
          <span className="absolute -translate-x-1/2 font-bold text-ink" style={{ left: `${x(median)}%` }}>{median.toLocaleString('ko-KR')}</span>
          <span className="absolute right-0">{hi.toLocaleString('ko-KR')}만원</span>
        </div>
      </div>

      {/* 범위를 크게 벗어난 견적일 때만 한 줄 */}
      {far && (
        <p className="mt-3 text-[13px] leading-relaxed text-ink-2 bg-bg rounded-xl p-3">
          10건 중 8건이 든 범위({won(p10)}~{won(p90)}) 밖이에요. 공사 범위나 자재가 다른 경우가 많으니 견적서 항목을 먼저 견줘 보세요.{' '}
          <Link href="/ask" className="underline text-ink" onClick={() => track('sise_to_ask', { page: slug })}>견적서 물어보기</Link>
        </p>
      )}
    </section>
  );
}
