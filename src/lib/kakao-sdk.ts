// ──────────────────────────────────────────────
// 카카오 공유 도구(Kakao JS SDK) 불러오기 — 2026년 12월 27일
//
// 왜: 홈 계산기와 공유받은 견적서는 SDK 를 불러오는 코드가 없어서, 블로그 글을 먼저 본 사람이 아니면
//     카카오톡 공유가 늘 링크 복사로만 동작했다.
//
// 언제 불러오나: 공유 단추가 화면에 들어오고 페이지가 다 뜬 뒤 한가할 때(첫 화면 속도에 영향 없게).
//   누른 뒤에 불러오기 시작하면 브라우저가 공유 창을 팝업으로 보고 막을 수 있어 미리 준비해 둔다.
//   준비 전에 누르면 그때 바로 불러온다.
//
// window.Kakao 타입과 script id("kakao-sdk")는 블로그 공유 단추(components/blog/ShareButtons.tsx)와 같이 쓴다.
// ──────────────────────────────────────────────
'use client';

import { useEffect, type RefObject } from 'react';

/**
 * ★ 카카오톡 공유 스위치 — 사이트의 모든 카카오 공유 단추가 이 한 줄을 따른다.
 *
 * 2026-12-28 끔: 운영의 NEXT_PUBLIC_KAKAO_JS_KEY 를 카카오가 거절해(오류 4011) 누른 사람이 "요청 실패" 화면을 봤다.
 * 키를 고쳐 재배포한 뒤 true 로 바꾸면 켜진다.
 *   꺼져 있는 동안: 홈 계산기·공유받은 견적서 단추 = 링크 복사, 블로그 글의 카카오 단추 = 안 보임(글 끝에 링크 복사 단추가 있다)
 */
export const KAKAO_SHARE_ON: boolean = false;

const SDK_ID = 'kakao-sdk';
const SDK_URL = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.2/kakao.min.js';
/** 단추를 누른 사람이 기다리는 최대 시간. 넘으면 링크 복사로 넘어간다 */
const LOAD_TIMEOUT_MS = 3000;

/** 공개용 JS 키. 환경변수 값 끝에 줄바꿈이 섞여 들어와도 되게 앞뒤 공백을 뗀다 */
const KAKAO_JS_KEY = process.env.NEXT_PUBLIC_KAKAO_JS_KEY?.trim();

type KakaoShareApi = NonNullable<NonNullable<Window['Kakao']>['Share']>;

/** 이미 불러와져 있으면 초기화까지 끝내고 공유 기능을 돌려준다. 아직이거나 키가 없으면 null */
export function getKakaoShare(): KakaoShareApi | null {
  const kakao = typeof window === 'undefined' ? undefined : window.Kakao;
  if (!KAKAO_SHARE_ON || !KAKAO_JS_KEY || !kakao) return null;
  try {
    if (!kakao.isInitialized()) kakao.init(KAKAO_JS_KEY);
    return kakao.isInitialized() ? (kakao.Share ?? null) : null;
  } catch {
    return null;
  }
}

/** 불러오는 중이면 같은 약속을 나눠 쓴다(script 가 두 번 붙지 않게) */
let loading: Promise<KakaoShareApi | null> | null = null;

/** SDK 를 불러와 공유 기능을 돌려준다. 실패·시간 초과면 null(다음에 부르면 다시 시도한다) */
export function loadKakaoShare(): Promise<KakaoShareApi | null> {
  const ready = getKakaoShare();
  if (ready || !KAKAO_SHARE_ON || !KAKAO_JS_KEY) return Promise.resolve(ready);
  if (loading) return loading;

  loading = new Promise<KakaoShareApi | null>((resolve) => {
    // 블로그 쪽이 이미 붙여 둔 script 가 있으면 그것을 기다린다
    let script = document.getElementById(SDK_ID) as HTMLScriptElement | null;
    const isNew = !script;
    if (!script) {
      script = document.createElement('script');
      script.id = SDK_ID;
      script.src = SDK_URL;
      script.crossOrigin = 'anonymous';
      script.async = true;
    }
    const el = script;
    const finish = (share: KakaoShareApi | null) => {
      clearTimeout(timer);
      loading = null;
      // 실패한 script 는 떼어 내야 다음 시도에서 새로 붙일 수 있다
      if (!share) el.remove();
      resolve(share);
    };
    const timer = setTimeout(() => finish(getKakaoShare()), LOAD_TIMEOUT_MS);
    el.addEventListener('load', () => finish(getKakaoShare()), { once: true });
    el.addEventListener('error', () => finish(null), { once: true });
    if (isNew) document.head.appendChild(el);
  });
  return loading;
}

/** 공유 단추(ref)가 화면에 들어오면, 페이지가 다 뜬 뒤 한가할 때 SDK 를 미리 불러온다 */
export function usePreloadKakaoShare(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!KAKAO_SHARE_ON || !el || typeof IntersectionObserver === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const preload = () => {
      // requestIdleCallback 이 없는 브라우저(사파리)는 잠깐 뒤에 불러온다
      if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => void loadKakaoShare());
      else timer = setTimeout(() => void loadKakaoShare(), 300);
    };
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      if (document.readyState === 'complete') preload();
      else window.addEventListener('load', preload, { once: true });
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      window.removeEventListener('load', preload);
      clearTimeout(timer);
    };
  }, [ref]);
}
