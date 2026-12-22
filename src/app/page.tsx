// ──────────────────────────────────────────────
// 홈 — 서버 래퍼. 통계 띠 숫자를 서버에서 집계(1시간 캐시)해
// 클라이언트 화면(HomeClient)에 props 로 넘긴다. (클라이언트에서 DB 호출 금지)
// 2026-12-22: 건수(shown = 실제 수 그대로, 3차에서 +1,000 폐지)와 함께 오늘 증가분(delta)도 넘긴다 — 통계 칸 숫자 옆 "+5" 표시용.
//   2차: 둘째 칸 세부 항목 줄 수(items)와 그 증가분(itemsDelta)도 넘긴다.
//   4차: 견적서 건수 칸을 화면에서 빼서 세부 항목 줄 수·증가분·갱신일만 넘긴다(운영자 지시, '만든 이유' 구역 리디자인).
// ──────────────────────────────────────────────
import HomeClient from './HomeClient';
import { getItemCount } from '@/lib/stats/estimateCount';

export const revalidate = 3600;

// [검색 색인 — 2026년 11월 09일] 홈 정본 주소. ?utm 같은 변형 주소·/ig·/th 가 전부 이 주소로 모인다.
export const metadata = { alternates: { canonical: 'https://ulmadna.com/' } };

export default async function Home() {
  const { items, itemsDelta, updated } = await getItemCount();
  return <HomeClient itemCount={items} itemDelta={itemsDelta} itemsUpdated={updated} />;
}
