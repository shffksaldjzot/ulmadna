// ──────────────────────────────────────────────
// 공용 푸터 — 홈·계산기 허브·블로그(목록·글·본 글) 전부 이 하나만 쓴다.
//
// 2026-09-15 형아 지시(디자인 통일 작업 A): 블로그 SiteFooter(소개·문의·개인정보처리방침·
// RSS·실접속자·면책 1줄)를 정본으로 삼아 통일. 홈·계산기에 있던 긴 면책 문단은 여기
// 한 줄로 줄여 흡수했다(참고용 예상 금액·업체 등록 확인).
// 2026년 09월 28일: "당사자 아님" 문구는 형아 결정으로 뺐다.
//
// 하단 탭(BottomTabs)도 이 컴포넌트가 같이 렌더한다 — 이 푸터를 쓰는 페이지는 자동으로
// 하단 탭도 따라온다(블로그 글/본 글 페이지는 이 파일을 고치지 않고도 탭이 생기는 이유).
// 계산기 입력·결과 화면(자체 하단 고정 버튼이 있음)은 이 푸터를 쓰지 않는다.
// ──────────────────────────────────────────────

'use client';
// 2026-10-28: 메뉴 링크는 prefetch={false} — 페이지마다 메뉴 대상 페이지를 미리 불러와 CDN 요청이 크게 불어났음

import Link from 'next/link';
import { useEffect, useState } from 'react';
import Container from './Container';
import BottomTabs from './BottomTabs';
import BusinessInfo, { LiabilityNote } from './BusinessInfo';

/** 지금 보고 있는 사람 수 — blog.css에 기대지 않고 이 컴포넌트 안에서 직접 그린다 */
function LiveNow() {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    // 2026-10-10: 전에는 방문자마다 고유 id를 만들어 Upstash에 핑(ZADD)을 쌓았지만,
    // 이제 서버가 GA4 실시간 활성 사용자 수를 대신 세어주므로 그냥 물어보기만 하면 된다.
    const ping = async () => {
      // 2026-10-28: 탭이 숨겨져 있으면(다른 탭 보는 중) 묻지 않는다 — Vercel CDN 요청 1위가 이 신호였음
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const r = await fetch('/api/presence', { cache: 'no-store' });
        const d = await r.json();
        setCount(typeof d.count === 'number' ? d.count : null);
      } catch {
        /* 실패해도 화면엔 그냥 안 보이면 그만 — 조용히 무시 */
      }
    };
    ping();
    // 2026-10-28: 60초 → 5분. 숫자는 대략값이면 충분하고, 요청 수(무료 한도)를 5분의 1로 줄인다
    const t = setInterval(ping, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, []);

  if (count == null) return null;
  return (
    <span className="inline-flex items-center gap-1.5 t-sub font-semibold text-ink-2">
      <span className="w-2 h-2 rounded-full bg-safe" aria-hidden="true" />
      지금 <b className="text-accent">{count.toLocaleString()}</b>명이 보고 있어요
    </span>
  );
}

export default function SiteFooter() {
  return (
    <>
      <footer className="border-t border-line bg-bg">
        <Container className="pt-8 pb-24 lg:pb-8 flex flex-col items-center gap-3 text-center">
          <LiveNow />
          {/* 2026-10-29 폴리싱 묶음 A: 링크마다 높이 44px·최소 폭 44px(글자 크기는 그대로).
              전에는 글자 높이(18~20px)만큼만 눌렸다. 위아래 여백이 링크 안으로 들어가서 줄 간격(gap-y)은 0으로 */}
          <nav aria-label="바닥글 메뉴" className="flex flex-wrap justify-center gap-x-2">
            <Link prefetch={false} href="/calc" className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 t-sub font-semibold text-ink-2 hover:text-accent">계산기</Link>
            <Link prefetch={false} href="/blog" className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 t-sub font-semibold text-ink-2 hover:text-accent">블로그</Link>
            <Link prefetch={false} href="/about" className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 t-sub font-semibold text-ink-2 hover:text-accent">소개</Link>
            <Link prefetch={false} href="/contact" className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 t-sub font-semibold text-ink-2 hover:text-accent">문의</Link>
            <Link prefetch={false} href="/terms" className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 t-sub font-semibold text-ink-2 hover:text-accent">이용약관</Link>
            <Link prefetch={false} href="/privacy" className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 t-sub font-semibold text-ink-2 hover:text-accent">개인정보처리방침</Link>
            <Link prefetch={false} href="/ads-terms" className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 t-sub font-semibold text-ink-2 hover:text-accent">광고 약관</Link>
            <Link prefetch={false} href="/refund" className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 t-sub font-semibold text-ink-2 hover:text-accent">환불 규정</Link>
            <Link prefetch={false} href="/sponsor" className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 t-sub font-semibold text-ink-2 hover:text-accent">광고 안내</Link>
            <a href="/feed.xml" aria-label="RSS 구독" className="inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-1 t-sub font-semibold text-ink-2 hover:text-accent">
              <svg viewBox="0 0 24 24" aria-hidden="true" className="w-3 h-3 fill-current">
                <circle cx="5" cy="19" r="2.6" />
                <path d="M3 10.6v3.1a7.3 7.3 0 0 1 7.3 7.3h3.1A10.4 10.4 0 0 0 3 10.6z" />
                <path d="M3 3v3.1c8.2 0 14.9 6.7 14.9 14.9H21C21 11.1 12.9 3 3 3z" />
              </svg>
              RSS
            </a>
          </nav>
          {/* 안내 한 줄: 참고용 예상 금액 · 업체 등록 확인
              2026년 09월 28일 형아 결정으로 "계약 당사자가 아닙니다"는 뺐다(직접 문의 버튼과 어긋나서) */}
          {/* 문장마다 한 묶음(block) + 낱말 안 끊기 + 줄 길이 고르게 — "확인하세요."만 떨어지지 않게 */}
          <p className="t-sub text-ink-2 max-w-[560px] leading-relaxed break-keep">
            <span className="block text-balance">얼마드나의 견적은 참고용 예상 금액입니다.</span>{' '}
            <span className="block text-balance">시공 전 업체의 사업자·건설업 등록 여부를 꼭 확인하세요.</span>
          </p>
          {/* 사업자 정보(결제사 심사 대비) — 정본은 src/lib/business.ts */}
          {/* 2026-10-29 형아 요청: 푸터에선 접어서 한 줄만(누르면 펼침) */}
          {/* 2026-12-25: 접힌 한 줄은 "사업자정보 ▾"만(운영사 이름은 펼쳐야 보임) */}
          <BusinessInfo className="max-w-[560px] text-[12px]" collapsed summary="사업자정보" />
          {/* 2026년 11월 23일: 결제사 심사 요청 — 민원 책임 문구는 접지 않고 항상 보이게 */}
          <LiabilityNote className="max-w-[560px] text-[12px] text-ink-2" />
          {/* 2026-10-29: 흐린 글자(/70) → 보조 글자색 그대로(대비 확보) */}
          <p className="t-sub text-ink-2">© 2026 얼마드나</p>
        </Container>
      </footer>
      <BottomTabs />
    </>
  );
}
