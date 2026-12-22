// 실제 견적 비교(시세) 화면의 작은 아이콘 — 사이트 방식대로 인라인 SVG, 선 굵기 1.8, 색은 글자색을 따른다(2026-12-22)
import type { SiseIconName } from '@/lib/sise/data';

type Name = SiseIconName | 'doc' | 'chart' | 'info' | 'calc' | 'arrow' | 'check' | 'lock' | 'upload' | 'up' | 'down' | 'ask' | 'ruler';

const PATHS: Record<Name, React.ReactNode> = {
  home: <><path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 10v9.5h13V10" /><path d="M10 19.5v-5h4v5" /></>,
  bath: <><path d="M4 12h16v2.5a4.5 4.5 0 0 1-4.5 4.5h-7A4.5 4.5 0 0 1 4 14.5V12z" /><path d="M6.5 12V6.5a2 2 0 0 1 3.6-1.2" /><path d="M8 19l-1 2M16 19l1 2" /></>,
  window: <><rect x="4" y="4" width="16" height="16" rx="1.5" /><path d="M12 4v16M4 12h16" /></>,
  aircon: <><rect x="3" y="5" width="18" height="8" rx="2" /><path d="M7 10h10" /><path d="M8 16.5c0 1.2-1 1.5-1 2.8M12 16.5c0 1.2-1 1.5-1 2.8M16 16.5c0 1.2-1 1.5-1 2.8" /></>,
  kitchen: <><rect x="4" y="9" width="16" height="11" rx="1.5" /><path d="M4 13h16M9 16h2M7 9V5h4" /></>,
  wall: <><rect x="4" y="4" width="16" height="16" rx="1.5" /><path d="M4 9.5h16M4 15h16M9 4v5.5M15 9.5V15M9 15v5" /></>,
  doc: <><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10.5A.5.5 0 0 1 6.5 20V4a.5.5 0 0 1 .5-.5z" /><path d="M13.5 3.5V8h4.5" /></>,
  chart: <><path d="M4 20h16" /><path d="M7 20v-6M12 20V8M17 20v-9" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5M12 7.6v.4" /></>,
  calc: <><rect x="5" y="3.5" width="14" height="17" rx="2" /><path d="M8 7.5h8M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01" /></>,
  arrow: <path d="M9 5l7 7-7 7" />,
  check: <><circle cx="12" cy="12" r="8.5" /><path d="M8.5 12.3l2.3 2.3 4.7-4.9" /></>,
  lock: <><rect x="5.5" y="10.5" width="13" height="9.5" rx="2" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></>,
  // 2026-12-22 내 견적서 비교
  upload: <><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10.5A.5.5 0 0 1 6.5 20V4a.5.5 0 0 1 .5-.5z" /><path d="M12 17.5v-6.5M9.3 13.6 12 11l2.7 2.6" /></>,
  up: <path d="M12 19V5M6.5 10.5 12 5l5.5 5.5" />,
  down: <path d="M12 5v14M6.5 13.5 12 19l5.5-5.5" />,
  ask: <><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6M12 16.8v.2" /></>,
  ruler: <><rect x="3" y="8" width="18" height="8" rx="1.5" /><path d="M7 8v3M11 8v4M15 8v3M19 8v2" /></>,
};

export default function SiseIcon({ name, className = 'w-5 h-5' }: { name: Name; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`${className} flex-none fill-none stroke-current`} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name]}
    </svg>
  );
}
