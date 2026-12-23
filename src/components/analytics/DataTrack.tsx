'use client';
// ──────────────────────────────────────────────
// 표시만 달면 누른 횟수를 세는 감시 하나(2026-12-23) — 루트 layout 에 한 번만 둔다. 화면엔 안 그림.
//
// 서버에서 그린 링크(계산기 카드 등)에는 onClick 을 달 수 없어서, 문서에 클릭 감시 하나만 걸고
//   data-track="이벤트 이름"  +  data-track-<값 이름>="값"
// 이 붙은 요소를 누르면 그 이벤트를 GA 로 보낸다(값 이름의 '-'는 '_'로 바뀐다).
//   예) <a data-track="calc_card_click" data-track-place="home:wallpaper" data-track-process="wallpaper">
//
// 같은 이벤트 이름 규칙(…_click)과 기존 도우미(track)를 쓴다. 봇·미리보기에서는 보내지 않는다.
// ──────────────────────────────────────────────
import { useEffect } from 'react';
import { trackBh } from '@/lib/behavior';
import type { TrackParams } from '@/lib/analytics';

export default function DataTrack() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.('[data-track]') as HTMLElement | null;
      if (!el) return;
      const name = el.dataset.track;
      if (!name) return;
      const params: TrackParams = {};
      for (const [k, v] of Object.entries(el.dataset)) {
        // dataset 이름: data-track-place → trackPlace
        if (!k.startsWith('track') || k === 'track' || v == null) continue;
        const key = k.slice(5).replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`).replace(/^_/, '');
        params[key] = v;
      }
      trackBh(name, params);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  return null;
}
