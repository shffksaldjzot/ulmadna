// ──────────────────────────────────────────────
// 세부 공정 데이터 수 집계 (홈 통계 띠 + 물어보기 빅데이터 상자 공용, 서버 전용)
//
// [출처] Supabase 표 ask_stats 의 key='global' 행, data.items · data.itemsDelta
//        (집컴 build-stats.mjs 가 매일 09:10 예약 작업 UlmadnaAskStatsDaily 로 넣는 값).
//        items = 판독된 견적서의 세부 항목 줄 중 금액이 있는 줄 수(더하는 숫자 없음), itemsDelta = 어제 대비 증가분.
// [2026-12-22 4차] 운영자 지시: 화면에서 견적서 건수(real)를 빼고 세부 공정 데이터 한 숫자만 크게 보여 준다.
//        그래서 이 파일은 items 와 itemsDelta 만 돌려준다. real·shown·delta 는 Supabase 에 계속 쌓이지만
//        (계산기 근거 표시 등에 쓸 수 있게) 화면은 읽지 않는다. 반환 모양이 바뀌어 캐시 열쇠를 v6 으로 올렸다.
//        (이전 경과: 12-22 1차 매일 갱신·증가 표시 / 2차 세부 항목 수 추가 / 3차 "+1,000" 규칙 폐지)
//        2026-12-22 실행 결과: items 20,578 / itemsDelta +2.
//        같은 날 "만든 이유" 구역 리디자인: 숫자 옆 갱신일 조각("12.22 갱신")용으로 updated 도 돌려준다.
// [2026-12-22 5차] 숫자 통일(운영자 지시): build-stats.mjs 가 items 를 "중복 뺀" 기준(사이트 시세 생성기와 같은 규칙)으로 바꾸고
//        sheets(실제 견적서 장수)를 더했다. 홈·물어보기·/sise/about 이 모두 이 값을 읽는다. 캐시 열쇠 v7.
//        2026-12-22 실행 결과: sheets 935 / items 20,318(전 기준 20,578).
// [캐시] unstable_cache 1시간(3600초) — 방문마다 DB를 치지 않는다.
// [폴백] 표/키가 없거나 연결 실패면 마지막 알려진 값(FALLBACK)을 돌려준다(증가분은 0 = 표시 안 함).
// ──────────────────────────────────────────────
import 'server-only';
import { unstable_cache } from 'next/cache';
import { adminOrNull } from '@/lib/ask/server';

export type ItemCount = {
  /** 세부 공정 데이터 = 금액 있는 세부 항목 줄 수(실제 값 그대로) */
  items: number;
  /** 어제 대비 증가분(0 이하면 0 — 화면에서 안 보임) */
  itemsDelta: number;
  /** 실제 견적서 장수(중복 뺀 기준). 값이 없으면 null — 쓰는 화면이 자기 자료 값으로 대신한다 */
  sheets: number | null;
  /** 마지막 갱신일 "2026.12.22"(없으면 null — 화면에서 날짜 조각 숨김) */
  updated: string | null;
};

/** DB 실패 시 쓰는 마지막 알려진 값(2026-12-22 기준) */
export const FALLBACK: ItemCount = { items: 20318, itemsDelta: 0, sheets: null, updated: null };

/** 실제 DB 조회(캐시 안쪽). 실패하면 throw 하지 않고 폴백 값을 돌려준다 */
async function fetchCount(): Promise<ItemCount> {
  const sb = adminOrNull();
  if (!sb) return FALLBACK;
  try {
    const { data, error } = await sb.from('ask_stats').select('data').eq('key', 'global').maybeSingle();
    if (error || !data) return FALLBACK;
    const d = (data.data ?? {}) as Record<string, unknown>;
    const pos = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.round(v) : 0);
    const items = pos(d.items);
    // 0 이하·비정상 값이면 폴백(화면에 0건이 뜨는 사고 방지)
    if (!items) return FALLBACK;
    const updated = typeof d.updated === 'string' && /^\d{4}[.-]\d{2}[.-]\d{2}/.test(d.updated) ? d.updated : null;
    return { items, itemsDelta: pos(d.itemsDelta), sheets: pos(d.sheets) || null, updated };
  } catch {
    return FALLBACK;
  }
}

/** 1시간 캐시된 세부 공정 데이터 수 + 오늘 증가분 */
export const getItemCount = unstable_cache(fetchCount, ['item-count-v7'], { revalidate: 3600 });
