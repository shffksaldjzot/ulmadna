// 홈 견적 계산기 묶음 그림(선으로 그린 24×24 아이콘)
// 글자 대신 그림으로 묶음을 알아보게 하려고 둔다(2026년 12월 22일).
import type { ReactNode } from 'react';

const PATHS: Record<string, ReactNode> = {
  demo: <path d="M14 4l6 6-3 3-6-6zM11 7L4 14l3 3 7-7M6 20h12" />,
  window: <><rect x="4" y="3" width="16" height="18" rx="1" /><path d="M12 3v18M4 12h16" /></>,
  expand: <path d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6" />,
  pipe: <path d="M4 8h9a3 3 0 0 1 3 3v9M4 5v6M13 20h6" />,
  bolt: <path d="M13 2L5 13h6l-1 9 8-11h-6z" />,
  snow: <path d="M12 3v18M4 7.5l16 9M20 7.5l-16 9" />,
  door: <><rect x="6" y="3" width="12" height="18" rx="1" /><circle cx="14.5" cy="12" r="1" /></>,
  gate: <><rect x="3" y="4" width="18" height="16" rx="1" /><path d="M9 4v16M15 4v16" /></>,
  bath: <><path d="M3 12h18v3a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" /><path d="M6 12V6a2 2 0 0 1 4 0" /></>,
  tile: <><rect x="3" y="3" width="18" height="18" rx="1" /><path d="M3 12h18M12 3v18" /></>,
  kitchen: <><rect x="3" y="10" width="18" height="10" rx="1" /><path d="M3 14h18M8 10V6h8v4" /></>,
  closet: <><rect x="4" y="3" width="16" height="18" rx="1" /><path d="M12 3v18M9.5 11v2M14.5 11v2" /></>,
  film: <path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5" />,
  wall: <><rect x="5" y="3" width="10" height="14" rx="1" /><path d="M15 6h4v12a2 2 0 0 1-4 0" /></>,
  floor: <path d="M3 6h18v12H3zM3 12h18M9 6v6M15 12v6" />,
  broom: <path d="M14 3l-4 9M6 21l2-7h6l2 7zM8 14l2-2h2l2 2" />,
  doc: <><path d="M6 3h9l4 4v14H6z" /><path d="M9 11h7M9 15h7" /></>,
  chev: <path d="M9 6l6 6-6 6" />,
  down: <path d="M6 9l6 6 6-6" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
};

interface IconProps {
  name: string;
  size?: number;
  className?: string;
}

/** 선 아이콘 한 개. 색은 글자색(currentColor)을 따른다 */
export default function CalcIcon({ name, size = 20, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {PATHS[name] ?? PATHS.doc}
    </svg>
  );
}
