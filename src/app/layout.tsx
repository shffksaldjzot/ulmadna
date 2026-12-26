import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import AuthProvider from "@/components/layout/AuthProvider";
// 페이지 이동(클라이언트 내비게이션)마다 GA4에 page_view를 보내주는 추적기.
// useSearchParams를 쓰기 때문에 Suspense로 감싸야 빌드 경고 없이 돈다.
import RouteChangeTracker from "@/components/layout/RouteChangeTracker";
// 공용 문의 시트 — 헤더 알약·하단 탭이 어디서든 열 수 있게 루트에 딱 한 번만 마운트
import ContactSheet from "@/components/layout/ContactSheet";
// 행동 측정(2026-12-23): data-track 표시 클릭 감시 + Microsoft Clarity(설정은 lib/clarity.ts 한 곳)
import DataTrack from "@/components/analytics/DataTrack";
import ClarityLoader from "@/components/analytics/ClarityLoader";

// env 값에 줄바꿈/공백이 붙는 경우가 있어 trim (GA ID 깨짐 방지)
const GA_ID = process.env.NEXT_PUBLIC_GA_ID?.trim();
// Vercel Web Analytics — 방문자 경로(유입 채널/페이지/디바이스) 추적용. GA와 별도로 동작
import { Analytics as VercelAnalytics } from "@vercel/analytics/next";

export const metadata: Metadata = {
  // 모든 상대주소(OG 이미지 등)를 절대주소로 바꿀 때 기준이 되는 주소.
  // 이게 없으면 카톡·페북 미리보기에서 이미지 주소가 localhost로 잡혀 안 보임.
  metadataBase: new URL("https://ulmadna.com"),
  title: "얼마드나 — 무료 인테리어 견적 계산기 | 회원가입 없이 바로 사용",
  description: "평형과 공정만 고르면 인테리어 예상 견적이 바로 나옵니다. 회원가입 없이 완전 무료, 전화 영업 없음.",
  keywords: "인테리어 견적, 인테리어 비용, 리모델링 비용, 평당 가격, 인테리어 얼마",
  // RSS 구독 주소를 <head>에 알림 — 구독 앱·크롤러가 자동으로 찾아감
  alternates: {
    types: {
      "application/rss+xml": [{ url: "https://ulmadna.com/feed.xml", title: "얼마드나 블로그" }],
    },
  },
  icons: {
    icon: [
      // /favicon.ico 는 src/app/favicon.ico 파일이 자동으로 <head>에 붙으므로 여기 안 적음
      // (public/ 에 같은 이름을 또 두면 어느 그림이 나가는지 헷갈림 — 두지 말 것)
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  openGraph: {
    title: "얼마드나 — 무료 인테리어 견적 계산기",
    description: "회원가입 없이 바로 사용, 전화 영업 없음. 평형·자재·공정 선택하면 예상 견적이 나와요.",
    url: "https://ulmadna.com",
    siteName: "얼마드나",
    // 이미지는 src/app/opengraph-image.png 파일이 자동으로 붙으므로 여기 따로 안 적음
    // (직접 적으면 파일 것과 두 장이 되어 미리보기가 엉뚱한 걸 고를 수 있음)
    locale: "ko_KR",
    type: "website",
  },
  // 구글 서치콘솔 'HTML 태그' 인증용. 토큰은 어차피 HTML에 공개되는 값이라 직접 명시
  // (env로 덮어쓰기도 가능). 메타태그 <meta name="google-site-verification" ...> 자동 생성.
  verification: {
    google:
      process.env.GOOGLE_SITE_VERIFICATION?.trim() ||
      "WaSjktLgL1zVR7K_nLqxT1-QjgC2V9wZgj9Z29bdkLg",
    // 네이버 서치어드바이저 소유확인 태그 (2026-08-27 등록) — 네이버 검색 유입 공략 1층.
    // <meta name="naver-site-verification" ...> 자동 생성됨. 이것도 공개되는 값이라 직접 명시.
    other: {
      "naver-site-verification": "fd2ae300bb75c7c5de41ec8f4bed6be9e820b2dd",
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col" style={{ fontFamily: "'Pretendard Variable', Pretendard, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}>
        <AuthProvider>
          {children}
        </AuthProvider>
        {/* 문의 시트 — 평소엔 닫혀 있어 화면에 아무것도 안 그림(null 반환) */}
        <ContactSheet />
        {/* 라우트 이동 추적 — 화면엔 아무것도 안 그림(null 반환). fallback도 null이라 안전 */}
        <Suspense fallback={null}>
          <RouteChangeTracker />
        </Suspense>
        {/* GA4 — 순수 script 태그(브라우저 즉시 실행). next/script afterInteractive가
            인라인 실행 안 하는 문제 회피. React 19가 script 호이스팅 지원. */}
        {GA_ID && (
          <>
            <script async src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} />
            <script
              dangerouslySetInnerHTML={{
                __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}');`,
              }}
            />
          </>
        )}
        {/* data-track="이벤트" 가 붙은 요소를 누르면 GA 로 보낸다(서버에서 그린 링크용) — 화면엔 안 그림 */}
        <DataTrack />
        {/* Microsoft Clarity(화면 이용 모습) — GA 바로 옆에서 관리. ID 가 비었거나 로컬·관리자 화면·봇이면 안 불러온다.
            늦게 불러와(lazyOnload) 첫 화면 그리기를 막지 않는다. ID 자리: src/lib/clarity.ts CLARITY_PROJECT_ID */}
        <Suspense fallback={null}>
          <ClarityLoader />
        </Suspense>
        {/* Google AdSense 로더 — 사이트 소유권 확인 + 광고 게재 토대.
            Auto Ads는 AdSense 대시보드에서 ON, 수동 광고단위는 AdsenseUnit 컴포넌트로. */}
        <script
          async
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9736248258361709"
          crossOrigin="anonymous"
        />
        {/* Vercel Web Analytics — 유입 경로 추적용 */}
        <VercelAnalytics />
      </body>
    </html>
  );
}
