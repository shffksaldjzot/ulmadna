// 내 공정 순서 물어보기 한 줄(2026-12-22) — 물어보기 글쓰기 화면으로(이 글을 맥락으로 붙임 ?from=)
import Link from "next/link";
import NxIcon from "./NxIcon";

export default function NextAsk({ slug }: { slug: string }) {
  return (
    <div className="nx nx-ask">
      <Link href={`/ask/new?from=${encodeURIComponent(slug)}`} className="nx-row-btn" data-nx="ask_order">
        <NxIcon name="chat" size={18} className="nx-row-ico" />
        <span>내 공정 순서 물어보기</span>
        <NxIcon name="arrow" size={16} className="nx-row-arrow" />
      </Link>
    </div>
  );
}
