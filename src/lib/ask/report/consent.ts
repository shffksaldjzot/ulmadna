/**
 * 통계 동의 칸 스위치(2026-12-22, 내 견적서 비교)
 *
 * 2026-12-22(2차) 형아 결정으로 기본 켜짐: 운영 DB에 ask_posts.stats_consent 칸 적용,
 *   처리방침 문구 반영, 집 PC 작업자 ASK_STATS_CONSENT=1 까지 끝낸 뒤 켰다.
 *   이 PC에 Vercel 환경 변수를 넣을 길이 없어 코드 기본값을 켜짐으로 둔다.
 * 끄는 법: Vercel 환경 변수 ASK_STATS_CONSENT_ON=0 → 올리기 화면에 동의 칸이 안 보이고,
 *   서버도 stats_consent 를 저장하지 않는다(예전과 같은 동작, 작업자는 null 글을 예전처럼 통계에 넣음).
 */
export const statsConsentOn = () => process.env.ASK_STATS_CONSENT_ON !== '0';

/** 동의 칸의 처음 값 — 켜 둠(형아 결정 2026-12-22) */
export const STATS_CONSENT_DEFAULT = true;
