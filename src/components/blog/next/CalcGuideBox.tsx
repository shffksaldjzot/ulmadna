// 계산기 길잡이 상자(2026-12-23) — 비용 글 중간(첫 금액 표 아래쯤)에서 맞는 계산기·실제 견적 비교로.
// 아이콘 + 한 줄(무엇을 계산하는지) + 누르는 곳 하나. 설명 문장은 늘리지 않는다.
// 다른 "다음 걸음" 줄 단추(.nx-row-btn)와 같은 폭·둥근 정도·간격. 누른 횟수: next_step_click place=calc_guide.
import Link from "next/link";
import NxIcon from "./NxIcon";
import type { CalcGuide } from "@/lib/blog-next-steps";

export default function CalcGuideBox({ guide }: { guide: CalcGuide }) {
  return (
    <div className="nx nx-guide" data-guide={guide.to}>
      <Link href={guide.href} className="nx-row-btn nx-guide-btn" data-nx="calc_guide" data-nx-to={guide.to}>
        <span className="nx-guide-ico" aria-hidden="true">
          <NxIcon name={guide.icon} size={20} />
        </span>
        <span className="nx-guide-line">{guide.line}</span>
        <span className="nx-guide-cta">
          {guide.cta}
          <NxIcon name="arrow" size={14} />
        </span>
      </Link>
    </div>
  );
}
