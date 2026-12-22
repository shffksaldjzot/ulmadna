'use client';
// ─────────────────────────────────────────────────────────────
// 목록 자동 더보기 + 뒤로 왔을 때 되살리기 (블로그·물어보기 목록 공용) — 2026-12-22
//
// [자동 더보기] useAutoMore(ref, enabled, onMore, deps)
//   목록 끝에 둔 표시(ref)가 화면 아래 600px 안으로 들어오면 onMore 를 부른다(IntersectionObserver).
//   deps 가 바뀔 때마다 관찰을 새로 건다 → 한 묶음을 붙였는데도 표시가 아직 화면 근처면 바로 한 번 더 부른다.
//   관찰 기능이 없거나(옛 브라우저) 거는 중 오류가 나면 false 를 돌려준다 → 화면은 "더보기" 단추를 예비로 보인다.
//
// [뒤로 왔을 때] saveListState / takeListState
//   글을 눌러 들어가기 직전에 지금 목록 상태(불러온 개수·스크롤 위치 등)를 sessionStorage 에 한 번 적어 두고,
//   "뒤로 가기"로 목록에 다시 왔을 때만(앞으로/뒤로 이동 직후 또는 새로고침된 뒤로 가기) 꺼내 쓴다.
//   메뉴로 새로 들어온 경우에는 쓰지 않는다(처음부터). 한 번 꺼내면 지운다.
// ─────────────────────────────────────────────────────────────
import { useEffect, useState, type DependencyList, type RefObject } from 'react';

/** 화면 끝에서 이만큼 남았을 때 미리 불러온다 */
const AHEAD = '0px 0px 600px 0px';

export function useAutoMore(ref: RefObject<Element | null>, enabled: boolean, onMore: () => void, deps: DependencyList): boolean {
  const [supported, setSupported] = useState(true);
  useEffect(() => {
    if (!enabled) return;
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) {
      setSupported(false);
      return;
    }
    const el = ref.current;
    if (!el) return;
    let io: IntersectionObserver | null = null;
    try {
      io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) onMore();
        },
        { rootMargin: AHEAD },
      );
      io.observe(el);
    } catch {
      setSupported(false);
      return;
    }
    return () => io?.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);
  return supported;
}

// ── 뒤로 가기 감지: 이 모듈이 처음 읽힐 때부터 popstate 시각을 적어 둔다 ──
let lastPop = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    lastPop = Date.now();
  });
}

/** 지금 화면이 "뒤로/앞으로 가기"로 열린 것인가 */
function cameBack(): boolean {
  if (Date.now() - lastPop < 3000) return true; // 같은 탭 안에서 뒤로(앱 안 이동)
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    // 글 화면에서 새로고침한 뒤 뒤로 온 경우 등 — 페이지가 새로 읽힌 직후에만 믿는다
    return nav?.type === 'back_forward' && performance.now() < 10000;
  } catch {
    return false;
  }
}

/** 되살릴 수 있는 시간 — 너무 오래된 기록은 버린다 */
const MAX_AGE = 30 * 60 * 1000;

export function saveListState<T extends object>(key: string, data: T): void {
  try {
    sessionStorage.setItem(`list:${key}`, JSON.stringify({ t: Date.now(), path: location.pathname + location.search, data }));
  } catch {
    /* 저장 공간이 없거나 막혀 있으면 되살리기만 포기 */
  }
}

export function takeListState<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(`list:${key}`);
    if (!raw) return null;
    sessionStorage.removeItem(`list:${key}`);
    const v = JSON.parse(raw) as { t: number; path: string; data: T };
    if (!cameBack()) return null;
    if (Date.now() - v.t > MAX_AGE || v.path !== location.pathname + location.search) return null;
    return v.data;
  } catch {
    return null;
  }
}

/** 되살린 스크롤 위치로 — 목록이 다 그려진 다음 틀(프레임)에서. 앱 이동 쪽의 맨 위 이동보다 뒤에 오게 두 번 미룬다 */
export function restoreScroll(y: number): void {
  requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
}
