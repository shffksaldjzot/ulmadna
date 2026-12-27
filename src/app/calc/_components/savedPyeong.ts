import { exclusiveSqmToPyeong } from '@/lib/v1/areaUnits';

/** 저장할 때 적어 둘 공급 평형 — 평형 방식일 때만. ㎡로 넣었으면 평으로 바꾸고, 실측이면 없음 */
export function savedPyeong(
  inputMode: string,
  state: { areaUnit?: '평' | '㎡'; pyeong?: number; exclusiveSqm?: number },
): number | undefined {
  if (inputMode !== '평형') return undefined;
  return state.areaUnit === '㎡' && state.exclusiveSqm ? Math.round(exclusiveSqmToPyeong(state.exclusiveSqm)) : state.pyeong;
}
