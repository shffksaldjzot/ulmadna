'use client';
// ──────────────────────────────────────────────
// Microsoft Clarity 불러오기(2026-12-23) — 설정은 lib/clarity.ts 한 곳.
//  - 첫 화면 그리기를 막지 않게 늦게 불러온다(next/script lazyOnload = 페이지가 다 뜬 뒤 쉬는 틈에).
//  - 안 불러오는 곳: ID 비었음 · 로컬 개발(localhost 등) · 관리자/업체 관리 화면 · 봇·미리보기·자동화 브라우저.
//  - 불러온 뒤 관리자 화면으로 옮기면 기록을 멈춘다(clarity("stop")).
// ──────────────────────────────────────────────
import Script from 'next/script';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { CLARITY_ID, CLARITY_ON, CLARITY_SKIP_PATHS } from '@/lib/clarity';
import { behaviorAllowed } from '@/lib/behavior';

type ClarityFn = (...args: unknown[]) => void;

const noop = () => () => {};

/** 불러와도 되는 브라우저인가 — 로컬·봇에서는 안 부른다(시험용 ?bh_debug=1 이 봇 검사를 풀어도 로컬은 막는다) */
function clientAllowed(): boolean {
  if (!CLARITY_ON) return false;
  const host = window.location.hostname;
  const local = host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local');
  return !local && behaviorAllowed();
}

const skipPath = (p: string) => CLARITY_SKIP_PATHS.some((s) => p === s || p.startsWith(`${s}/`));

export default function ClarityLoader() {
  const pathname = usePathname() || '/';
  // 브라우저에서만 알 수 있는 조건(호스트·봇) — 서버 그림에서는 늘 false
  const ok = useSyncExternalStore(noop, clientAllowed, () => false);

  // 관리자 화면으로 옮기면 멈추고, 다시 나오면 다시 시작(멈춘 적이 있을 때만)
  const stopped = useRef(false);
  useEffect(() => {
    const c = (window as unknown as { clarity?: ClarityFn }).clarity;
    if (!c) return;
    const skip = skipPath(pathname);
    if (skip === stopped.current) return;
    try {
      c(skip ? 'stop' : 'start');
      stopped.current = skip;
    } catch {
      // 기록 도구 문제로 화면이 깨지면 안 된다
    }
  }, [pathname]);

  if (!ok || skipPath(pathname)) return null;
  return (
    <Script id="ms-clarity" strategy="lazyOnload">
      {`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${CLARITY_ID}");`}
    </Script>
  );
}
