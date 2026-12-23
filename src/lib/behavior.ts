// ──────────────────────────────────────────────
// 행동 측정 공용 도우미(2026-12-23) — "사람들이 어디서 무엇을 하는지" 재는 장치들이 같이 쓴다.
//
//  - behaviorAllowed(): 봇·미리보기·자동화 브라우저에서는 보내지 않는다(검색 로봇, 카카오·페북 링크 미리보기,
//    브라우저가 미리 그려 두는 화면 등). 시험할 때는 주소에 ?bh_debug=1 을 한 번 붙이면 그 탭에서 풀린다.
//  - 구간 값: 금액·평형·초는 원래 숫자 대신 구간(예: "3000-5000")으로 보낸다. 사람을 알아볼 수 있는 값은 넣지 않는다.
//  - onceInView(): 같은 항목은 한 페이지뷰에서 한 번만 보낸다(주소가 바뀌면 새 페이지뷰로 본다).
//
// 보내는 함수는 기존 track()(lib/analytics.ts)을 그대로 쓴다 — gtag 가 없으면 조용히 끝난다.
// ──────────────────────────────────────────────
'use client';

import { track, type TrackParams } from '@/lib/analytics';

/** 봇·미리보기 표시 낱말(사용자 에이전트) */
const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|kakaotalk-scrap|scrap|lighthouse|headless|pagespeed|ptst|bingpreview|yeti|daum|python|curl|wget/i;

/** 시험용 풀기 — 주소에 ?bh_debug=1 이 있으면 이 탭(세션)에서는 봇 검사를 건너뛴다 */
function debugOn(): boolean {
  try {
    if (new URLSearchParams(window.location.search).get('bh_debug') === '1') sessionStorage.setItem('bh_debug', '1');
    return sessionStorage.getItem('bh_debug') === '1';
  } catch {
    return false;
  }
}

/** 이 브라우저에서 행동 측정을 보내도 되는가 */
export function behaviorAllowed(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (debugOn()) return true;
  const doc = document as Document & { prerendering?: boolean };
  if (doc.prerendering) return false; // 브라우저가 미리 그려 둔 화면(아직 사람이 안 봄)
  if ((navigator as Navigator & { webdriver?: boolean }).webdriver) return false; // 자동화 브라우저
  return !BOT_RE.test(navigator.userAgent || '');
}

/** 봇 검사를 거친 track() */
export function trackBh(event: string, params?: TrackParams): void {
  if (!behaviorAllowed()) return;
  track(event, params);
}

// ── 한 페이지뷰에 한 번 ──
let viewKey = '';
let sent = new Set<string>();

/** 같은 열쇠는 한 페이지뷰(같은 주소)에 한 번만 true. 주소가 바뀌면 처음부터 다시 센다 */
export function onceInView(key: string): boolean {
  const k = typeof window === 'undefined' ? '' : window.location.pathname;
  if (k !== viewKey) {
    viewKey = k;
    sent = new Set();
  }
  if (sent.has(key)) return false;
  sent.add(key);
  return true;
}

// ── 구간 값 ──

/** 머문 초 → 구간 */
export function secBand(sec: number): string {
  if (sec < 10) return '5-10';
  if (sec < 30) return '10-30';
  if (sec < 60) return '30-60';
  if (sec < 180) return '60-180';
  return '180+';
}

/** 원 → 만원 구간(예상 금액) */
export function totalBand(won: number): string {
  const man = won / 10000;
  if (man <= 0) return '0';
  if (man < 500) return '0-500';
  if (man < 1000) return '500-1000';
  if (man < 2000) return '1000-2000';
  if (man < 3000) return '2000-3000';
  if (man < 5000) return '3000-5000';
  if (man < 8000) return '5000-8000';
  return '8000+';
}

/** 글자를 n 글자로 자른다(구역 제목 등 — GA 값 길이 제한 100자 안쪽으로 짧게) */
export function clip(s: string, n = 30): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n) : t;
}
