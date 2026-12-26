/**
 * 홈 계산기 평형 단추 목록 — 계산기(AreaSelector)와 블로그 글 안 예산 칸이 같은 목록을 쓴다(2026-12-22 분리).
 * 사람들이 말하는 공급평 표기 + 전용 타입 병기. 정본 평당 단가가 공급평 기준이라 선택한 평수를 그대로 곱한다.
 */
export const PRESET_AREAS = [
  { pyeong: 18, label: '18평', sub: '소형', badge: null },
  { pyeong: 24, label: '24평', sub: '59타입', badge: null },
  { pyeong: 30, label: '30평', sub: '74타입', badge: null },
  { pyeong: 34, label: '34평', sub: '84타입', badge: '국평' },
  { pyeong: 40, label: '40평', sub: '99타입', badge: null },
  { pyeong: 45, label: '45평', sub: '114타입', badge: null },
] as const;

/** 직접입력 허용 범위(평) */
export const MIN_AREA = 10;
export const MAX_AREA = 80;

/**
 * 주소 쿼리의 평형(?a=34)을 읽는다 — 블로그 예산 칸의 "세부 항목까지 조정하기"가 이 값으로 계산기를 연다.
 * (공유 주소도 같은 a 를 쓰고 decodeFromUrl 이 이 함수로 읽는다.) 범위 밖·숫자 아님이면 null.
 */
export function areaFromQuery(search: string): number | null {
  const v = Number(new URLSearchParams(search).get('a'));
  return Number.isInteger(v) && v >= MIN_AREA && v <= MAX_AREA ? v : null;
}
