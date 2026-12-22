/**
 * 통계 동의 칸 스위치(2026-12-22, 내 견적서 비교)
 *
 * 켜는 순서: ① supabase/migrations/20261222_ask_stats_consent.sql 적용 → ② 처리방침 문안 반영 →
 *           ③ 집 PC 작업자 ASK_STATS_CONSENT=1 → ④ 사이트 환경 변수 ASK_STATS_CONSENT_ON=1
 * 꺼져 있으면 올리기 화면에 동의 칸이 안 보이고, 서버도 stats_consent 를 저장하지 않는다(예전과 같은 동작).
 */
export const statsConsentOn = () => process.env.ASK_STATS_CONSENT_ON === '1';

/** 동의 칸의 처음 값(운영자 결정 전 제안: 켜 둠 — 설계.md 참고) */
export const STATS_CONSENT_DEFAULT = true;
