'use client';

// 견적서에 따로 적히는 항목 — 접힌 칸. 계산값에는 영향 없음(받은 견적서를 볼 때 확인용).
// 2026년 12월 22일: 손으로 적은 목록 대신 실제 올수리 견적에서 센 "별도 기재율"과 금액 중앙값을 보여 준다.
import { pricebook } from '@/lib/calc-v2/pricebook';

export default function MissingChecklist() {
  const rows = pricebook.meta.separateLines;
  const n = pricebook.meta.counts.full;
  return (
    <details className="bg-white rounded-2xl px-5 py-4 shadow-sm border border-gray-100 group">
      <summary className="text-xs font-bold text-brown cursor-pointer list-none flex items-center justify-between">
        견적서에 따로 적히는 항목
        <span className="text-gray-300 group-open:rotate-180 transition-transform">▾</span>
      </summary>
      <p className="text-[10px] text-gray-400 mt-2">올수리 견적 {n.toLocaleString('ko-KR')}장 중 따로 적힌 비율 · 금액은 적힌 견적의 중앙값 · 부가세 전</p>
      <ul className="mt-2">
        {rows.map(r => (
          <li key={r.label} className="grid grid-cols-[1fr_44px_72px] items-center h-9 text-xs border-t border-gray-50 first:border-t-0">
            <span className="text-gray-600">{r.label}</span>
            <span className="text-right font-bold text-brown tabular-nums">{r.rate}%</span>
            <span className="text-right text-gray-400 tabular-nums">{Math.round(r.median / 10000).toLocaleString('ko-KR')}만원</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
