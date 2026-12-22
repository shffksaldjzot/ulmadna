// ──────────────────────────────────────────────
// 홈 "만든 이유" 구역 — 세부 견적 항목 수 하나가 주인공 (2026-12-22 리디자인, 운영자 지시 "리디자인해 버려")
//
// 전: 작은 머리글 + 왼쪽 정렬 제목 + 설명 두 줄 + 노란 "참고 안내" 상자 + 가운데 정렬 숫자 3칸(833건·20,578건·100%).
//     위는 왼쪽·아래는 가운데라 따로 놀고, 핵심 숫자가 맨 아래 작게 있었고, PC 오른쪽 절반이 비었다.
// 후: 휴대폰 = 전부 가운데 한 줄기(제목 → 보조 줄 → 큰 숫자 → 갱신일 → 아이콘 3개 → 작은 안내 한 줄).
//     PC = 2단(왼쪽 문구·아이콘 / 오른쪽 큰 숫자) — 빈 오른쪽 절반을 숫자가 채운다.
//   - 숫자: 판독한 실제 견적서의 세부 항목 줄 중 금액 있는 줄 수(ask_stats items, 매일 09:10 갱신, 더하는 숫자 없음).
//     오늘 늘었으면 숫자 오른쪽 같은 줄·아래선에 강조색 "+N"(숫자 절반 크기, 0이면 안 보임). CountUp 움직임 유지.
//   - 견적서 건수(833)는 화면에서 뺐다(운영자 지시). 집계·DB 값은 그대로.
//   - 설명 문단과 노란 상자는 없애고 "참고용 예상 금액" 안내만 작은 한 줄로(계산 결과 화면에도 같은 안내가 있음).
//   - 문구 금지어: 정확한 견적·업계 최대·국내 유일·셀인·카페 이름·도토리·독점. 출처는 "실제 견적서"로만.
// ──────────────────────────────────────────────
'use client';

import type { SVGProps } from 'react';
import CountUp from '@/components/CountUp';
import Container from '@/components/layout/Container';

type Props = {
  /** 세부 견적 항목 수(금액 있는 줄) */
  items: number;
  /** 오늘 증가분(0이면 안 보임) */
  itemsDelta: number;
  /** 마지막 갱신일 "2026.12.22" — 없으면 날짜 조각을 숨김 */
  updated: string | null;
};

// ── 선 아이콘(사이트 v1 아이콘과 같은 20칸·선 굵기 1.6) ──
function IconDoc(p: SVGProps<SVGSVGElement>) {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" {...p}>
      <path d="M5 2.5h6.5L15 6v11a.5.5 0 0 1-.5.5h-9A.5.5 0 0 1 5 17V2.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M11.5 2.5V6H15M7.5 10h5M7.5 13h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function IconNoPhone(p: SVGProps<SVGSVGElement>) {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" {...p}>
      <rect x="6" y="2.5" width="8" height="15" rx="1.8" stroke="currentColor" strokeWidth="1.6" />
      <path d="M9 15h2M3.5 3.5l13 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
function IconWon(p: SVGProps<SVGSVGElement>) {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" {...p}>
      <circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M6.5 7l1.6 6 1.9-5 1.9 5 1.6-6M6 9.6h8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function IconCalendar(p: SVGProps<SVGSVGElement>) {
  return (
    <svg width="14" height="14" viewBox="0 0 20 20" fill="none" aria-hidden="true" {...p}>
      <rect x="3" y="4.5" width="14" height="12.5" rx="1.8" stroke="currentColor" strokeWidth="1.7" />
      <path d="M3 8.5h14M7 2.5v3.5M13 2.5v3.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

const POINTS = [
  { Icon: IconDoc, text: '실제 견적서' },
  { Icon: IconNoPhone, text: '연락처 없이' },
  { Icon: IconWon, text: '이용료 0원' },
];

/** "2026.12.22" → "12.22" */
const mmdd = (d: string | null) => {
  const m = d ? /^\d{4}[.-](\d{2})[.-](\d{2})/.exec(d) : null;
  return m ? `${m[1]}.${m[2]}` : '';
};

export default function DataBasisSection({ items, itemsDelta, updated }: Props) {
  const inc = itemsDelta > 0 ? `+${itemsDelta.toLocaleString()}` : '';
  const day = mmdd(updated);

  return (
    <section className="bg-cream py-14 sm:py-16 px-4 lg:px-0" aria-labelledby="data-basis-title">
      {/* 휴대폰: 한 줄기 가운데 정렬 / PC: 2단(왼쪽 문구 · 오른쪽 숫자) */}
      <Container className="max-lg:px-0 flex flex-col items-center text-center lg:grid lg:grid-cols-2 lg:items-center lg:text-left lg:gap-16">
        {/* 왼쪽(휴대폰은 위): 제목 한 줄 + 보조 한 줄 */}
        <div className="lg:order-1">
          <h2 id="data-basis-title" className="text-[22px] sm:text-[28px] lg:text-[32px] font-bold text-brown leading-snug tracking-tight">
            견적 받기 전엔 예산,
            <br />
            받은 뒤엔 비교 기준
          </h2>
          <p className="mt-3 text-sm sm:text-base text-ink-2 leading-relaxed">실제 견적서로 만든 공사비 범위, 계획 세우기엔 충분합니다</p>

          {/* PC에서만 왼쪽 아래에 아이콘 3개 + 안내 줄(휴대폰은 숫자 아래로) */}
          <div className="hidden lg:block">
            <Points align="start" />
            <Notice />
          </div>
        </div>

        {/* 오른쪽(휴대폰은 가운데): 주인공 숫자 */}
        <div className="mt-9 lg:mt-0 lg:order-2 flex flex-col items-center">
          <p className="inline-flex items-baseline gap-[9px] text-[44px] sm:text-[56px] lg:text-[64px] font-extrabold text-brown leading-none tracking-tight whitespace-nowrap">
            {/* PC·태블릿: 왼쪽에 같은 폭의 보이지 않는 짝 → 숫자가 가운데 그대로 */}
            {inc && (
              <span aria-hidden="true" className="hidden sm:inline invisible text-[22px] sm:text-[28px] lg:text-[32px] font-bold leading-none tabular-nums tracking-normal">{inc}</span>
            )}
            <CountUp value={items} suffix="건" />
            {inc && (
              <span className="text-[22px] sm:text-[28px] lg:text-[32px] font-bold text-accent leading-none tabular-nums tracking-normal" aria-label={`오늘 ${itemsDelta}건 증가`}>
                {inc}
              </span>
            )}
          </p>
          {/* 숫자 이름 + 갱신일 한 조각(같은 줄·같은 글꼴) */}
          <p className="mt-3 flex items-center justify-center gap-2 text-[13px] sm:text-sm text-ink-2 leading-none">
            <span>세부 견적 항목</span>
            {day && (
              <>
                <span aria-hidden="true" className="text-line">|</span>
                <span className="inline-flex items-center gap-1">
                  <IconCalendar className="text-gold" />
                  {day} 갱신
                </span>
              </>
            )}
          </p>
        </div>

        {/* 휴대폰: 숫자 아래 아이콘 3개 + 안내 줄 */}
        <div className="lg:hidden">
          <Points align="center" />
          <Notice />
        </div>
      </Container>
    </section>
  );
}

// 아이콘 + 두세 낱말 3개 — 한 줄, 같은 높이·글꼴
function Points({ align }: { align: 'center' | 'start' }) {
  return (
    <ul className={`mt-8 flex flex-wrap gap-x-5 sm:gap-x-7 gap-y-2 ${align === 'center' ? 'justify-center' : 'justify-start'}`}>
      {POINTS.map(({ Icon, text }) => (
        <li key={text} className="inline-flex items-center gap-1.5 text-[13px] sm:text-sm font-medium text-brown leading-none whitespace-nowrap">
          <Icon className="text-gold shrink-0" />
          {text}
        </li>
      ))}
    </ul>
  );
}

// "참고용 예상 금액" 안내 — 작은 한 줄
function Notice() {
  return <p className="mt-5 text-[11px] sm:text-xs text-gray-400">참고용 예상 금액이며, 실제 비용은 현장마다 다릅니다</p>;
}
