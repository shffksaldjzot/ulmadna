// ──────────────────────────────────────────────
// 공유 단추 측정(2026-12-26) — 계산기 결과 공유가 쓰던 calc_cta_click 을 모든 공유 단추가 같이 쓴다.
//
//   target  = share(누름) → share_done(공유 창에서 보냄·복사 끝) | share_cancel(공유 창을 닫음)
//             카카오톡·X·페이스북은 결과를 알 수 없어 share(누름)만 있다.
//   process = 계산기 종류 · blog · ask
//   place   = 어느 화면의 단추인가(아래 SharePlace)
//   method  = kakao | native(기기 공유 창) | copy(링크 복사) | x | facebook
//             (주소에 붙는 utm_medium 은 native 만 이름이 webshare 다 — lib/share-utm.ts)
//
// 문서: docs/행동측정_20261223/이벤트목록.md "공유 단추"
// ──────────────────────────────────────────────
'use client';

import { track } from '@/lib/analytics';
import { trackBh } from '@/lib/behavior';

export type ShareMethod = 'kakao' | 'native' | 'copy' | 'x' | 'facebook';
/** home=홈 계산기 · calc_input=계산기 입력 화면의 결과 · calc_result=공유받은 견적서 · blog_end=글 끝 · ask_post=물어보기 글 */
export type SharePlace = 'home' | 'calc_input' | 'calc_result' | 'blog_end' | 'ask_post';

interface ShareInfo {
  process: string;
  place: SharePlace;
  method: ShareMethod;
  /** 블로그 글 주소 이름 */
  slug?: string;
  /** 물어보기 글 번호 */
  post_id?: number;
}

/**
 * 공유 단추 누름을 보내고, 끝난 뒤에 부를 두 함수를 돌려준다.
 *  - done(method?)  보냄·복사 성공. 공유 창이 안 떠서 복사로 바뀌었으면 method 에 'copy'
 *  - failed(error)  사람이 공유 창을 닫은 것(AbortError)만 share_cancel 로 보낸다
 */
export function trackShare(info: ShareInfo) {
  // 계산기 입력 화면의 공유는 처음부터 track 으로 세 왔다 — 세는 기준이 바뀌지 않게 그대로 둔다
  const send = info.place === 'calc_input' ? track : trackBh;
  send('calc_cta_click', { ...info, target: 'share' });
  return {
    done: (method: ShareMethod = info.method) => send('calc_cta_click', { ...info, method, target: 'share_done' }),
    failed: (error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') send('calc_cta_click', { ...info, target: 'share_cancel' });
    },
  };
}
