/**
 * 홈 견적 계산기 — 이 기기에 남는 최근 견적 기록("이전 견적과 비교하기"가 쓴다)
 *
 * 2026-12-28 다시 만듦. 전에는 값을 바꾸거나 화면을 열 때마다 새 줄이 쌓여(3개, 5초 규칙),
 *   처음 온 사람은 방금 만든 견적과 비교하게 되고, 새로고침 두 번이면 진짜 이전 견적이 사라졌다.
 *
 * 지금 규칙
 *  - 내용(평형 + 공정별 금액)이 같은 견적은 한 줄만 남는다 → 새로고침해도 쌓이지 않는다.
 *  - 한 번 열어 둔 동안(visit) 같은 평형·연식을 고치는 것은 그 줄을 갱신한다 → 스위치 여러 번이 이전 견적을 밀어내지 않는다.
 *  - 저장돼 있던 견적을 열어서 고치면 열었을 때의 견적은 따로 남는다(다음 날 와서 고쳐도 어제 것과 비교).
 *  - 비교 목록에는 지금 견적과 내용이 같은 줄이 나오지 않는다.
 *
 * total·perPyeong 은 공급가(부가세 별도)다. 보여 줄 때 calc-v2/vat.ts 로 더한다.
 */
import { normalizeHousing } from './migrate';
import type { EstimateInput, EstimateOutput } from './types';

export const HISTORY_KEY = 'ulmadna-history';
/** 남기는 줄 수(지금 견적 포함) */
export const HISTORY_MAX = 5;

export interface HistorySnapshot {
  timestamp: number;
  area: number;
  /** 예전 기록에만 있다(등급 단추가 있던 때) */
  grade?: string;
  housingType: string;
  /** 공급가(부가세 별도) 합계 */
  total: number;
  perPyeong: number;
  processes: { id: string; name: string; amount: number }[];
  /** 계산 기준 판 번호. 2 = 실제 견적 기준 단가표(예비비 없음). 없으면 예전 기준(이윤·예비비 포함) */
  basis?: number;
  /** 어느 방문에서 만들었나. 없으면 고치지 않고 열기만 한 것 또는 2026-12-28 전 기록 */
  visit?: number;
}

/** 내용이 같은지 보는 열쇠 — 연식은 금액을 바꾸지 않으므로 넣지 않는다 */
export function contentKey(h: Pick<HistorySnapshot, 'area' | 'processes'>): string {
  return `${h.area}|${h.processes.map((p) => `${p.id}:${p.amount}`).sort().join(',')}`;
}

/** 저장된 글자 → 기록. 모양이 이상한 줄과 내용이 겹치는 줄(예전에 쌓인 것)은 버린다 */
export function parseHistory(raw: string | null): HistorySnapshot[] {
  let list: unknown;
  try {
    list = JSON.parse(raw || '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  return (list as HistorySnapshot[]).filter((h) => {
    if (!h || typeof h.total !== 'number' || typeof h.area !== 'number' || !Array.isArray(h.processes)) return false;
    const key = contentKey(h);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * 지금 견적을 기록에 반영한다.
 * @param visit 이번 방문 번호. 저장된 것을 열기만 했으면 undefined(나중에 고쳐도 이 줄은 남는다)
 */
export function recordEstimate(
  list: HistorySnapshot[],
  input: EstimateInput,
  output: EstimateOutput,
  visit: number | undefined,
  now = Date.now(),
): HistorySnapshot[] {
  if (output.total <= 0) return list;
  const next: HistorySnapshot = {
    timestamp: now,
    area: input.basic.area,
    housingType: input.basic.housingType,
    total: output.total,
    perPyeong: output.perPyeong,
    processes: output.processes.map((p) => ({ id: p.id, name: p.name, amount: p.amount })),
    basis: 2,
    ...(visit === undefined ? {} : { visit }),
  };
  // 이번 방문에서 만지던 같은 평형·연식 줄은 새 내용으로 바뀐다
  const rest = visit === undefined
    ? list
    : list.filter((h) => !(h.visit === visit && h.area === next.area && normalizeHousing(h.housingType) === normalizeHousing(next.housingType)));
  const key = contentKey(next);
  const same = rest.find((h) => contentKey(h) === key);
  // 전에 만든 것과 내용이 같으면 그 줄(만든 때 그대로)을 맨 위로 올리기만 한다
  return [same ?? next, ...rest.filter((h) => h !== same)].slice(0, HISTORY_MAX);
}

/** 비교할 수 있는 이전 견적 — 지금 견적과 내용이 같은 줄은 뺀다 */
export function previousEstimates(list: HistorySnapshot[], area: number, output: EstimateOutput): HistorySnapshot[] {
  const key = contentKey({ area, processes: output.processes });
  return list.filter((h) => contentKey(h) !== key);
}

// ─── 브라우저 저장소 ───

const listeners = new Set<() => void>();

export function subscribeHistory(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** 저장된 글자 그대로(화면이 바뀐 것을 알아채는 값) */
export function readHistoryRaw(): string {
  try {
    return localStorage.getItem(HISTORY_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveToHistory(input: EstimateInput, output: EstimateOutput, visit: number | undefined) {
  const before = parseHistory(readHistoryRaw());
  const after = recordEstimate(before, input, output, visit);
  if (after === before) return;
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(after));
  } catch {
    // 저장 공간이 없거나 막혀 있으면 조용히 넘어간다
  }
  listeners.forEach((fn) => fn());
}
