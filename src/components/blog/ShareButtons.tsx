"use client";
// 블로그 글 외부 공유 버튼 — 카카오톡 + 모바일 기본공유(Web Share) + 링크복사 + X + 페이스북
import { useEffect, useState } from "react";
import { withShareUtm, type ShareCampaign } from "@/lib/share-utm";
import { trackShare, type ShareMethod } from "@/lib/share-track";

// 카카오 SDK 최소 타입 (window.Kakao)
type KakaoSDK = {
  isInitialized: () => boolean;
  init: (key: string) => void;
  Share?: {
    sendDefault: (settings: Record<string, unknown>) => void;
  };
};
declare global {
  interface Window {
    Kakao?: KakaoSDK;
  }
}

/**
 * 카카오톡 공유 — SDK 불러오기·초기화와 피드 카드 보내기(글 끝 공유 줄과 글 안 "카톡으로 보내기" 단추가 같이 쓴다).
 * ready 가 true 일 때만 단추를 보여 준다.
 */
// 2026-12-25: 보내는 주소에 출처 표시(utm_source=share&utm_medium=kakao&utm_campaign=blog) — lib/share-utm.ts
export function useKakaoShare({ url, title, description, image, campaign = "blog" }: { url: string; title: string; description?: string; image?: string; campaign?: ShareCampaign }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // 카카오 JS SDK 로드 + 초기화 (키는 공개용 NEXT_PUBLIC)
    const KEY = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;
    if (!KEY) return;
    const init = () => {
      try {
        if (window.Kakao && !window.Kakao.isInitialized()) window.Kakao.init(KEY);
        if (window.Kakao?.isInitialized()) setReady(true);
      } catch {
        /* 초기화 실패 시 카톡 버튼만 숨김 */
      }
    };
    if (window.Kakao) {
      init();
      return;
    }
    // SDK 스크립트가 아직 없으면 주입
    const existing = document.getElementById("kakao-sdk");
    if (existing) {
      existing.addEventListener("load", init);
      return;
    }
    const s = document.createElement("script");
    s.id = "kakao-sdk";
    s.src = "https://t1.kakaocdn.net/kakao_js_sdk/2.7.2/kakao.min.js";
    s.crossOrigin = "anonymous";
    s.onload = init;
    document.head.appendChild(s);
  }, []);

  // 카카오톡 공유 (피드 카드: 제목·설명·썸네일·링크)
  const share = () => {
    if (!window.Kakao?.Share) return;
    const link = withShareUtm(url, "kakao", campaign);
    window.Kakao.Share.sendDefault({
      objectType: "feed",
      content: {
        title,
        description: description || "",
        imageUrl: image || "",
        link: { mobileWebUrl: link, webUrl: link },
      },
      buttons: [
        { title: "글 보러가기", link: { mobileWebUrl: link, webUrl: link } },
      ],
    });
  };

  return { ready, share };
}

export function ShareButtons({
  slug,
  url,
  title,
  description,
  image,
}: {
  slug: string; // 글 주소 이름(공유 측정용)
  url: string;
  title: string;
  description?: string;
  image?: string; // 절대 URL (카카오 공유 카드 썸네일용)
}) {
  // 모바일 등 navigator.share 지원 기기에서만 "공유" 버튼 노출
  const [canNativeShare, setCanNativeShare] = useState(false);
  // 링크복사 눌렀을 때 "복사됨!" 잠깐 표시
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCanNativeShare(typeof navigator !== "undefined" && !!navigator.share);
  }, []);
  const { ready: kakaoReady, share: onKakao } = useKakaoShare({ url, title, description, image });
  // 공유 단추 누름(GA calc_cta_click target=share, 2026-12-26) — 이름 규칙은 lib/share-track.ts
  const press = (method: ShareMethod) => trackShare({ process: "blog", place: "blog_end", method, slug });

  // 모바일 기본 공유창(카톡·쓰레드·인스타 등 폰에 깔린 앱으로 공유)
  const onNativeShare = async () => {
    const sent = press("native");
    try {
      await navigator.share({ title, url: withShareUtm(url, "webshare", "blog") });
      sent.done();
    } catch (e) {
      sent.failed(e);
      /* 사용자가 취소하면 무시 */
    }
  };

  // 링크 복사
  const onCopy = async () => {
    const sent = press("copy");
    try {
      await navigator.clipboard.writeText(withShareUtm(url, "copy", "blog"));
      sent.done();
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* 클립보드 차단 환경이면 무시 */
    }
  };

  // X(트위터)·페이스북 공유 URL — 넘기는 글 주소에만 utm(2026-12-25)
  const xUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(withShareUtm(url, "x", "blog"))}`;
  const fbUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(withShareUtm(url, "facebook", "blog"))}`;

  return (
    <div className="blog-share">
      <span className="blog-share-label">이 글 공유하기</span>
      <div className="blog-share-btns">
        {kakaoReady && (
          <button type="button" className="blog-share-btn kakao" onClick={() => { press("kakao"); onKakao(); }} aria-label="카카오톡으로 공유">
            <span aria-hidden>💬</span> 카카오톡
          </button>
        )}
        {canNativeShare && (
          <button type="button" className="blog-share-btn" onClick={onNativeShare} aria-label="공유">
            <span aria-hidden>📤</span> 공유
          </button>
        )}
        <button type="button" className="blog-share-btn" onClick={onCopy} aria-label="링크 복사">
          <span aria-hidden>🔗</span> {copied ? "복사됨!" : "링크 복사"}
        </button>
        <a
          className="blog-share-btn"
          href={xUrl}
          onClick={() => press("x")}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="X에 공유"
        >
          <span aria-hidden>𝕏</span> X
        </a>
        <a
          className="blog-share-btn"
          href={fbUrl}
          onClick={() => press("facebook")}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="페이스북에 공유"
        >
          <span aria-hidden>f</span> 페이스북
        </a>
      </div>
    </div>
  );
}
