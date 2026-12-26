// ──────────────────────────────────────────────
// 물어보기 — 선 아이콘 모음 (시안 svg 그대로, 아이콘 꾸러미 안 씀)
// 작성일: 2026년 10월 03일
// 2026-12-22: 사진 뷰어용 닫기·다음·돋보기 +/− 아이콘 추가(질문 글 사진을 같은 화면에서 확대·넘기기).
// ──────────────────────────────────────────────

/** 말풍선(댓글 수·질문하기 단추) */
export function IcBubble() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 5h16v11H9l-5 4z" />
    </svg>
  );
}
/** 더하기(질문하기) */
export function IcPlus() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
/** 돋보기(검색) */
export function IcSearch() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </svg>
  );
}
/** 왼쪽 꺾쇠(뒤로) */
export function IcBack() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="m15 5-7 7 7 7" />
    </svg>
  );
}
/** 책갈피(저장) */
export function IcBookmark() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 4h10v17l-5-3-5 3z" />
    </svg>
  );
}
/** 공유 */
export function IcShare() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4v11M8 8l4-4 4 4M5 14v5h14v-5" />
    </svg>
  );
}
/** 닫기(사진 뷰어) — 2026-12-22 */
export function IcClose() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}
/** 오른쪽 꺾쇠(다음 사진) — 2026-12-22 */
export function IcNext() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="m9 5 7 7-7 7" />
    </svg>
  );
}
/** 돋보기 + (확대) — 2026-12-22 */
export function IcZoomIn() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2M8.5 11h5M11 8.5v5" />
    </svg>
  );
}
/** 돋보기 − (축소) — 2026-12-22 */
export function IcZoomOut() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2M8.5 11h5" />
    </svg>
  );
}
/** 휴지통(내 글 삭제) — 2026-12-26 */
export function IcTrash() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5" />
    </svg>
  );
}
