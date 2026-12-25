// 물어보기 한 줄(2026-12-22) — 물어보기 글쓰기 화면으로(이 글을 맥락으로 붙임 ?from=)
// 기본은 반셀프 글의 "내 공정 순서 물어보기". 하자 글은 글자·말머리(?cat=)·측정 이름만 바꿔 쓴다(2026-12-25).
import Link from "next/link";
import NxIcon from "./NxIcon";

export default function NextAsk({ slug, label = "내 공정 순서 물어보기", place = "ask_order", cat }: {
  slug: string;
  label?: string;
  place?: string;
  cat?: string;
}) {
  const href = `/ask/new?from=${encodeURIComponent(slug)}${cat ? `&cat=${encodeURIComponent(cat)}` : ""}`;
  return (
    <div className="nx nx-ask">
      <Link href={href} className="nx-row-btn" data-nx={place}>
        <NxIcon name="chat" size={18} className="nx-row-ico" />
        <span>{label}</span>
        <NxIcon name="arrow" size={16} className="nx-row-arrow" />
      </Link>
    </div>
  );
}
