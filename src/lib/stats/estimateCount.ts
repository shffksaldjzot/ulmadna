// ──────────────────────────────────────────────
// 견적서 건수 집계 (홈 통계 칸 + 물어보기 빅데이터 상자 공용, 서버 전용)
//
// [출처] Supabase 표 ask_stats 의 key='global' 행, data.real · data.delta
//        (집컴 build-stats.mjs 가 매일 09:10 예약 작업 UlmadnaAskStatsDaily 로 넣는 실제 견적서 수와
//         어제 대비 증가분).
// [2026-12-22 3차] 운영자 결정: 화면 숫자는 실제 수 그대로(10-03의 "실제 + 1,000" 규칙 폐지).
//        real 을 먼저 쓰고, real 이 없을 때만 shown(이제 real 과 같은 값)을 쓴다. 옛 1,833 캐시를 안 읽게 열쇠 v4.
// [2026-12-22] 숫자가 10-03 값(1,484)에 멈춰 있던 문제 수리(집컴 예약 작업이 없었음).
//        shown 과 함께 delta(오늘 증가분)도 돌려줘서 화면 숫자 옆에 "▲ 5"로 보여 준다.
//        반환 모양이 바뀌어서 캐시 열쇠를 v2 로 올렸다(옛 숫자 캐시를 읽지 않게).
//        2026-12-22 실행 결과: real 833 / delta +1.
// [2026-12-22 2차] 홈 둘째 칸 "세부 공정 데이터"도 실제 값으로: items(금액 있는 세부 항목 줄 수, 더하기 없음)
//        와 itemsDelta(오늘 증가분)를 함께 돌려준다. 반환 모양이 바뀌어 캐시 열쇠를 v3 로 올렸다.
//        2026-12-22 실행 결과: items 20,578 / itemsDelta +2.
// [캐시] unstable_cache 1시간(3600초) — 방문마다 DB를 치지 않는다.
// [폴백] 표/키가 없거나 연결 실패면 마지막 알려진 값(FALLBACK)을 돌려준다(증가분은 0 = 표시 안 함).
// ──────────────────────────────────────────────
import 'server-only';
import { unstable_cache } from 'next/cache';
import { adminOrNull } from '@/lib/ask/server';

export type EstimateCount = {
  /** 화면에 보이는 건수(실제 견적서 수 그대로) */
  shown: number;
  /** 어제 대비 증가분(0 이하면 0 — 화면에서 안 보임) */
  delta: number;
  /** 세부 공정 데이터 = 금액 있는 세부 항목 줄 수(실제 값 그대로) */
  items: number;
  /** 세부 항목 어제 대비 증가분(0 이하면 0) */
  itemsDelta: number;
};

/** DB 실패 시 쓰는 마지막 알려진 값(2026-12-22 기준) */
export const FALLBACK: EstimateCount = { shown: 833, delta: 0, items: 20578, itemsDelta: 0 };

/** 실제 DB 조회(캐시 안쪽). 실패하면 throw 하지 않고 폴백 값을 돌려준다 */
async function fetchCount(): Promise<EstimateCount> {
  const sb = adminOrNull();
  if (!sb) return FALLBACK;
  try {
    const { data, error } = await sb.from('ask_stats').select('data').eq('key', 'global').maybeSingle();
    if (error || !data) return FALLBACK;
    const d = (data.data ?? {}) as Record<string, unknown>;
    const real = typeof d.real === 'number' ? d.real : null;
    const shown = real ?? (typeof d.shown === 'number' ? d.shown : null);
    // 0 이하·비정상 값이면 폴백(화면에 0건이 뜨는 사고 방지)
    if (shown == null || !(shown > 0)) return FALLBACK;
    const pos = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.round(v) : 0);
    // 세부 항목 수가 아직 없거나 0이면 예비값(집컴 2차 스크립트 이전 행 대비)
    const items = pos(d.items) || FALLBACK.items;
    return { shown: Math.round(shown), delta: pos(d.delta), items, itemsDelta: pos(d.items) ? pos(d.itemsDelta) : 0 };
  } catch {
    return FALLBACK;
  }
}

/** 1시간 캐시된 견적서 건수·세부 항목 수 + 오늘 증가분 */
export const getEstimateCount = unstable_cache(fetchCount, ['estimate-count-v4'], { revalidate: 3600 });
