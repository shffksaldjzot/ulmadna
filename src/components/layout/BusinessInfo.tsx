// ──────────────────────────────────────────────
// 사업자 정보 표기 — 푸터·약관류 하단에서 공용으로 쓴다 (2026-10-28, PG 심사 대비)
// 값은 전부 src/lib/business.ts 에서 읽는다. 작은 글씨 2~3줄로 모바일에서도 짧게.
// 2026-10-29: 푸터처럼 눈에 덜 띄게 둘 곳은 collapsed 로 — 평소엔 "상호 · 사업자정보 ▾" 한 줄,
//   누르면 전체가 펼쳐진다(법이 요구하는 표시는 유지, 쿠팡·오늘의집 푸터와 같은 방식).
//   약관·소개 페이지는 기본값(펼침) 그대로.
// ──────────────────────────────────────────────

import { BUSINESS as B } from '@/lib/business';

/** 사업자 정보 본문 3줄 */
function Lines() {
  return (
    <>
      <p>
        상호 {B.name} · 서비스명 {B.serviceName} · 대표 {B.ceo}
      </p>
      <p>
        사업자등록번호 {B.bizNo}{' '}
        <a
          href={B.bizCheckUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-accent"
        >
          [사업자정보확인]
        </a>{' '}
        · 통신판매업 {B.mailOrderNo}
      </p>
      <p>
        {B.address} · 전화 {B.phone} · {B.email}
      </p>
    </>
  );
}

/**
 * 문의처 한 줄 — 푸터 하단에 접지 않고 항상 보이게 둔다.
 * 2026년 11월 23일 결제사(KG이니시스) 심사 요청("하단 고지 필수")으로 민원 책임 문장과 함께 넣었던 것.
 * 2026년 12월 26일 형아 결정: 앞의 민원 책임 문장(운영사 이름이 보이던 문장)은 뺐다.
 * 메일·전화는 정본(src/lib/business.ts)에서 읽는다.
 */
export function InquiryNote({ className = '' }: { className?: string }) {
  return (
    // 줄바꿈: 줄 길이 고르게, "유선: 번호 로"는 중간에서 안 끊기게
    <p className={`t-sub leading-relaxed break-keep text-balance ${className}`}>
      자세한 문의는 Email: {B.email}, <span className="whitespace-nowrap">유선: {B.phone} 로</span> 가능합니다.
    </p>
  );
}

export default function BusinessInfo({
  className = '',
  collapsed = false,
  summary,
  summaryClassName,
}: {
  className?: string;
  /** true 면 접힌 한 줄로 시작(푸터용). 누르면 펼쳐진다 */
  collapsed?: boolean;
  /** 접힌 한 줄 글자(▾ 앞). 안 주면 "상호 · 사업자정보" — 공통 푸터 기본값 */
  summary?: string;
  /** 접힌 한 줄 글자색 등. 안 주면 밝은 배경용 기본색 */
  summaryClassName?: string;
}) {
  // 2026-10-29: 흐린 글자(/80) → 보조 글자색 그대로(대비 확보)
  const base = `not-italic t-sub text-ink-2 leading-relaxed ${className}`;
  if (!collapsed) {
    return (
      <address className={base}>
        <Lines />
      </address>
    );
  }
  return (
    <details className={base}>
      {/* 접힌 상태 한 줄 — 기본 화살표는 숨기고 글자 끝에 ▾ 로만 표시 */}
      <summary
        className={`cursor-pointer list-none select-none [&::-webkit-details-marker]:hidden ${
          summaryClassName ?? 'text-ink-2 hover:text-ink'
        }`}
      >
        {summary ?? `${B.name} · 사업자정보`} ▾
      </summary>
      <address className="not-italic mt-2">
        <Lines />
      </address>
    </details>
  );
}
