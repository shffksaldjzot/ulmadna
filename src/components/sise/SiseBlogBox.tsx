// 블로그 글 본문 안의 작은 분포 박스(2026-12-22) — 가운데 값, 범위 막대, 건수, "실제 견적 비교"로 가는 링크.
// 자료 파일 값만 쓴다. 해당 칸의 페이지가 아직 공개 전이면 모아 보기(/sise)로 보낸다.
import Link from 'next/link';
import RangeBar from './RangeBar';
import SiseIcon from './SiseIcon';
import { getPage, isPublished } from '@/lib/sise/data';

const n = (v: number) => v.toLocaleString('ko-KR');

export default function SiseBlogBox({ slug, label }: { slug: string; label: string }) {
  const p = getPage(slug);
  if (!p) return null;
  const href = isPublished(slug) ? `/sise/${slug}` : '/sise';
  return (
    <aside className="sise-box not-prose my-6 rounded-card border border-line bg-surface p-5" aria-label={`${label} 실제 견적 분포`}>
      <div className="flex items-center gap-1.5 text-[13px] font-semibold text-ink-2">
        <SiseIcon name="doc" className="w-4 h-4 text-brown" />
        {label}
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="text-[32px] font-extrabold leading-none text-brown tabular-nums">
          {n(p.median)}
          <span className="text-[16px] font-bold ml-0.5">만원</span>
        </span>
        <span className="text-[13px] font-semibold text-ink-2">가운데 값 · 부가세 별도</span>
      </div>
      <div className="mt-4">
        <RangeBar p10={p.p10} p25={p.p25} median={p.median} p75={p.p75} p90={p.p90} compact />
      </div>
      <div className="mt-2 text-[14px] text-ink">
        실제 견적서 {n(p.n)}건 · 절반이 <b className="tabular-nums">{n(p.p25)}~{n(p.p75)}만원</b>
      </div>
      <Link
        href={href}
        className="mt-3 flex items-center justify-between h-11 px-4 rounded-xl bg-bg text-[14px] font-bold text-ink no-underline! hover:text-accent"
      >
        <span className="flex items-center gap-2">
          <SiseIcon name="chart" className="w-4 h-4 text-accent" />
          실제 견적 비교
        </span>
        <SiseIcon name="arrow" className="w-4 h-4 text-ink-2" />
      </Link>
    </aside>
  );
}
