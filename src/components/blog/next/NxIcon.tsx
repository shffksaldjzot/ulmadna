// 글 안 "다음 걸음" 부품의 선 아이콘 — 사이트 방식대로 인라인 SVG, 색은 글자색을 따른다(2026-12-22)
type Name = "chat" | "arrow" | "down" | "up" | "route" | "calc" | "kakao" | "doc" | "chart" | "upload";

const PATHS: Record<Name, React.ReactNode> = {
  chat: <path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 17h-8.5L6 20.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5zM8.5 10h7M8.5 13h4.5" />,
  arrow: <path d="M9 5l7 7-7 7" />,
  down: <path d="M6 9l6 6 6-6" />,
  up: <path d="M6 15l6-6 6 6" />,
  route: <><circle cx="6" cy="18" r="2.2" /><circle cx="18" cy="6" r="2.2" /><path d="M8.2 18H16a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h7.8" /></>,
  calc: <><rect x="5" y="3.5" width="14" height="17" rx="2" /><path d="M8 7.5h8M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01" /></>,
  kakao: <path d="M12 4.5c-4.7 0-8.5 2.9-8.5 6.5 0 2.3 1.6 4.4 4 5.5l-.9 3.4 3.9-2.6c.5.1 1 .1 1.5.1 4.7 0 8.5-2.9 8.5-6.4S16.7 4.5 12 4.5z" />,
  // 막대 그림(실제 견적 비교) — 2026-12-23
  chart: <><path d="M4 20h16" /><rect x="6" y="11" width="3" height="7" rx=".5" /><rect x="10.5" y="6" width="3" height="12" rx=".5" /><rect x="15" y="9" width="3" height="9" rx=".5" /></>,
  // 서류 + 위 화살표(견적서 올리기) — 실제 견적 비교 페이지 upload 아이콘과 같은 그림(2026-12-25)
  upload: <><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10.5A.5.5 0 0 1 6.5 20V4a.5.5 0 0 1 .5-.5z" /><path d="M12 17.5v-6.5M9.3 13.6 12 11l2.7 2.6" /></>,
  doc: <><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10.5A.5.5 0 0 1 6.5 20V4a.5.5 0 0 1 .5-.5z" /><path d="M13.5 3.5V8h4.5" /></>,
};

export default function NxIcon({ name, size = 18, className }: { name: Name; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
