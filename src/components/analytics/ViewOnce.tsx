'use client';
// 요소가 화면에 처음 보이면 이벤트 한 번(2026-12-23) — 예: 물어보기 견적서 비교 리포트를 본 것.
// 화면엔 안 그림. target = 지켜볼 요소의 id. 화면 위쪽 60% 안으로 들어오면 보낸다.
import { useEffect } from 'react';
import { onceInView, trackBh } from '@/lib/behavior';
import type { TrackParams } from '@/lib/analytics';

export default function ViewOnce({ target, event, params }: { target: string; event: string; params?: TrackParams }) {
  const p = JSON.stringify(params ?? {});
  useEffect(() => {
    const el = document.getElementById(target);
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (ents) => {
        if (!ents.some((x) => x.isIntersecting)) return;
        io.disconnect();
        if (onceInView(`${event}:${target}`)) trackBh(event, JSON.parse(p));
      },
      // 화면 높이보다 긴 요소도 잡히게: 비율 대신 "화면 위쪽 60% 안으로 들어왔는가"로 본다
      { threshold: 0, rootMargin: '0px 0px -40% 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [target, event, p]);
  return null;
}
