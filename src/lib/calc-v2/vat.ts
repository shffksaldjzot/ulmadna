/**
 * 홈 견적 계산기 부가세 — 사람이 보는 대표 금액은 전부 "부가세 포함"이다(2026-12-28 운영자 결정)
 *
 * 저장하는 값의 뜻은 바꾸지 않는다: total·perPyeong 은 예전부터 지금까지 늘 공급가(부가세 별도)다.
 *   엔진 결과(EstimateOutput) · 저장한 견적(saved_estimates.output) · 이 기기의 최근 기록(ulmadna-history) 모두 같다.
 * 그래서 예전 것과 새 것을 가리지 않고, 보여 줄 때 여기 함수로 한 번만 더한다(두 번 더해질 일이 없다).
 * 도배·바닥재 저장분(savedCalc)은 처음부터 부가세 포함이라 이 함수를 쓰지 않는다.
 */
import type { EstimateOutput } from './types';

export const VAT_RATE = 0.1;

/** 공급가 → 부가세(원) */
export const vatOf = (supply: number): number => Math.round(supply * VAT_RATE);

/** 공급가 → 부가세 포함(원) */
export const withVat = (supply: number): number => supply + vatOf(supply);

/** 공급가 합계 → 부가세 포함 평당 금액(원). 평형이 없으면 0 */
export const perPyeongWithVat = (supply: number, area: number): number => (area > 0 ? Math.round(withVat(supply) / area) : 0);

/** 원 → 만원(반올림) */
export const toMan = (won: number): number => Math.round(won / 10000);

/**
 * 결과 카드 내역(만원) — 공사비 + 공과잡비 + 부가세 = 합계가 눈으로 정확히 더해지게 맞춘 값.
 * 넷을 따로 반올림하면 1만원이 어긋날 수 있어(5,418 + 163 + 558 = 6,139 ≠ 6,138), 합계를 먼저 정하고
 * 세 줄은 버림한 뒤 모자란 1만원을 끝수가 큰 줄부터 나눠 준다. 줄마다 실제 값과의 차이는 1만원 미만이다.
 */
export function costRowsMan(o: Pick<EstimateOutput, 'subtotal' | 'overhead' | 'vat' | 'totalWithVat'>) {
  const total = toMan(o.totalWithVat);
  const won = [o.subtotal, o.overhead, o.vat];
  const rows = won.map((v) => Math.floor(v / 10000));
  const order = [0, 1, 2].sort((a, b) => (won[b] % 10000) - (won[a] % 10000));
  const short = total - (rows[0] + rows[1] + rows[2]);
  for (let i = 0; i < short; i++) rows[order[i]] += 1;
  return { subtotal: rows[0], overhead: rows[1], vat: rows[2], total };
}
