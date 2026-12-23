// ──────────────────────────────────────────────
// Microsoft Clarity(화면 이용 모습·히트맵) 설정 한 곳(2026-12-23 운영자 결정)
//
// [켜고 끄는 자리] 아래 CLARITY_PROJECT_ID 한 줄. 비우면('') 사이트 어디에서도 불러오지 않고,
//   처리방침의 Clarity 문단도 같이 숨는다. 환경변수 NEXT_PUBLIC_CLARITY_ID 가 있으면 그 값을 먼저 쓴다.
//   (프로젝트 ID 는 화면 코드에 그대로 실리는 공개 값이라 비밀이 아니다)
// [불러오는 곳] components/analytics/ClarityLoader.tsx — 루트 layout 의 GA 옆.
// [가리는 곳] 입력 구역·올린 사진에 data-clarity-mask="true" (목록은 docs/행동측정_20261223/이벤트목록.md)
// GA 와 Clarity 를 잇는 연동은 하지 않는다.
// ──────────────────────────────────────────────

/** Clarity 프로젝트 ID — 2026-12-23 운영자가 만든 프로젝트 */
export const CLARITY_PROJECT_ID = 'zxe9lyc8r3';

/** 실제로 쓸 ID(환경변수 우선). 빈 문자열이면 꺼짐 */
export const CLARITY_ID: string = (process.env.NEXT_PUBLIC_CLARITY_ID || CLARITY_PROJECT_ID).trim();

/** Clarity 가 켜져 있는가(처리방침 문단 표시 조건과 같다) */
export const CLARITY_ON: boolean = CLARITY_ID.length > 0;

/** 불러오지 않는 화면(관리자·업체 관리 등) — 주소 앞부분 */
export const CLARITY_SKIP_PATHS = ['/admin', '/admin-login', '/partner'];
