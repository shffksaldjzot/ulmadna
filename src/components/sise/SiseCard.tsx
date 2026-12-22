// 실제 견적 비교 카드 한 장 — /sise 모아 보기와 블로그 글 안(다음 걸음) 카드가 같이 쓴다(2026-12-22 분리).
// compact: 휴대폰에서 세 장이 한 줄에 들어가게 여백·글자만 줄인다(모양은 같음).
import Link from 'next/link';
import SiseIcon from './SiseIcon';
import type { publishedPages } from '@/lib/sise/data';

type Item = ReturnType<typeof publishedPages>[number];

export default function SiseCard({ p, compact = false, ...rest }: { p: Item; compact?: boolean } & Record<`data-${string}`, string>) {
  return (
    <Link
      href={`/sise/${p.slug}`}
      className={`flex flex-col h-full rounded-card border border-line bg-surface hover:border-accent transition-colors ${compact ? 'px-2.5 py-3 sm:p-4' : 'p-4'}`}
      {...rest}
    >
      <span className={`flex items-center gap-2 font-bold text-ink ${compact ? 'text-[14px] sm:text-[15px] leading-tight' : 'text-[15px]'}`}>
        <SiseIcon name={p.icon} className="w-5 h-5 text-brown" />
        {p.short}
      </span>
      <span className="mt-0.5 text-[12px] text-ink-2">{p.page.band === 'all' ? '전체 평형' : p.page.bandLabel}</span>
      <span className={`mt-auto pt-3 font-extrabold leading-none text-brown tabular-nums whitespace-nowrap ${compact ? 'text-[22px] sm:text-[26px]' : 'text-[26px]'}`}>
        {p.page.median.toLocaleString('ko-KR')}
        <span className="text-[14px] font-bold ml-0.5">만원</span>
      </span>
      {/* compact(휴대폰 세 장 한 줄)는 칸이 좁아 "견적 N건"으로 줄인다 */}
      <span className="mt-2 text-[12px] text-ink-2 tabular-nums whitespace-nowrap">
        {compact ? <><span className="sm:hidden">견적</span><span className="hidden sm:inline">실제 견적</span></> : '실제 견적'} {p.page.n}건
      </span>
    </Link>
  );
}
