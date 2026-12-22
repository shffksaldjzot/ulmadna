/**
 * 단가표(실제 견적 자료에서 생성)와 검증 숫자를 읽어 오는 곳
 *
 * - pricebook.json  : 묶음·선택지·수량 규칙·항목 금액과 출처 (scripts/calc-pricebook/build_pricebook.py 가 만든다)
 * - validation.json : 견적을 나눠서 확인한 오차와 범위 배율 (scripts/calc-pricebook/validate.py 가 만든다)
 */
import bookRaw from '@/data/calc-v2/pricebook.json';
import validationRaw from '@/data/calc-v2/validation.json';
import type { Group, Pricebook } from './types';

export const pricebook = bookRaw as unknown as Pricebook;

/** 검증 결과(결과 화면의 범위 띠와 근거 화면이 쓴다) */
export interface Validation {
  builtAt: string;
  /** 평형과 들어 있는 공정을 알 때: 견적 수와 중앙 오차율(%) */
  known: { n: number; homes: number; medianError: number; bias: number; under20: number; over20: number };
  /** 예전 단가표로 같은 견적을 계산했을 때 */
  before: { medianError: number; bias: number; under20: number; over20: number };
  /** 평형과 창호 여부만 알 때 */
  first: { n: number; medianError: number; bias: number };
  /** 세부 항목을 견적서에 적힌 대로 켠 상태의 오차(addOnly = 꺼짐 항목 중 적힌 것만 더 켬, both = 적힌 대로 전부) */
  asWritten?: { addOnly: { medianError: number; bias: number }; both: { medianError: number; bias: number } };
  /** 범위 배율: 실제 합계 ÷ 계산값 의 25%·75% 지점(절반이 든 범위), 10%·90% 지점(약 80%) */
  range: { p10: number; p25: number; p75: number; p90: number; inside50: number; inside80: number };
  /** 평형대별 근거 견적 수 */
  bands: Record<string, number>;
}
export const validation = validationRaw as unknown as Validation;

export function getGroup(id: string): Group | undefined {
  return pricebook.groups.find(g => g.id === id);
}
