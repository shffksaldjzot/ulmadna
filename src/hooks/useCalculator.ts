/**
 * 홈 견적 계산기 상태 관리 훅 (v2 엔진)
 * - 평형·연식·묶음별 선택이 바뀔 때마다 다시 계산
 * - 브라우저에 자동 저장/복원 (예전 구조로 저장된 값은 새 구조로 바꿔서 연다)
 *
 * 2026년 12월 22일: 계산 엔진을 src/lib/calc-v2 로 교체(실제 견적 기준 단가표, 묶음 16개).
 *                   등급 단추(기본·중급·고급)를 없앴다 — 자재는 묶음 안에서 실제 이름으로 고른다.
 */

'use client';

import { useReducer, useEffect, useRef } from 'react';
import type { EstimateAction, EstimateInput, EstimateOutput } from '@/lib/calc-v2/types';
import {
  applyArea,
  applyHousingType,
  calculate,
  createDefaultInput,
  setChoice,
  setExtra,
  setQty,
  toggleGroup,
} from '@/lib/calc-v2/engine';
import { normalizeInput } from '@/lib/calc-v2/migrate';
import { areaFromQuery } from '@/lib/calc-v2/areas';

/** 자동 저장 키(새 구조) */
export const STORAGE_KEY = 'ulmadna-v5-input';
/** 예전 구조 자동 저장 키 — 처음 한 번 읽어서 새 구조로 옮긴 뒤 지운다 */
const LEGACY_STORAGE_KEY = 'ulmadna-v4-input';
const HISTORY_KEY = 'ulmadna-history';

interface CalculatorState {
  input: EstimateInput;
  output: EstimateOutput;
}

function loadSavedInput(): EstimateInput | null {
  if (typeof window === 'undefined') return null;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return normalizeInput(JSON.parse(saved));
    // 예전 구조로 저장돼 있던 값: 새 구조로 바꿔서 열고, 예전 키는 지운다
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy) {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      return normalizeInput(JSON.parse(legacy));
    }
    return null;
  } catch {
    return null;
  }
}

function saveInput(input: EstimateInput) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(input));
  } catch {
    // 저장 공간이 없거나 막혀 있으면 조용히 넘어간다
  }
}

export interface HistorySnapshot {
  timestamp: number;
  area: number;
  /** 예전 기록에만 있다(등급 단추가 있던 때) */
  grade?: string;
  housingType: string;
  total: number;
  perPyeong: number;
  processes: { id: string; name: string; amount: number }[];
  /** 계산 기준 판 번호. 2 = 실제 견적 기준 단가표(부가세 별도, 예비비 없음). 없으면 예전 기준(이윤·예비비 포함) */
  basis?: number;
}

function saveHistory(output: EstimateOutput, input: EstimateInput) {
  if (typeof window === 'undefined') return;
  if (output.total <= 0) return;
  try {
    const existing: HistorySnapshot[] = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    const snapshot: HistorySnapshot = {
      timestamp: Date.now(),
      area: input.basic.area,
      housingType: input.basic.housingType,
      total: output.total,
      perPyeong: output.perPyeong,
      processes: output.processes.map(p => ({ id: p.id, name: p.name, amount: p.amount })),
      basis: 2,
    };
    // 최근 3개만 남기고, 5초 안에 겹치는 기록은 하나로 본다
    const filtered = existing.filter(h => Math.abs(h.timestamp - snapshot.timestamp) > 5000);
    const updated = [snapshot, ...filtered].slice(0, 3);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  } catch {
    // 무시
  }
}

const defaultInput = createDefaultInput();
const defaultOutput = calculate(defaultInput);

const initialState: CalculatorState = {
  input: defaultInput,
  output: defaultOutput,
};

function calculatorReducer(state: CalculatorState, action: EstimateAction): CalculatorState {
  let next: EstimateInput;
  switch (action.type) {
    case 'SET_AREA':
      next = applyArea(state.input, action.payload);
      break;
    case 'SET_HOUSING_TYPE':
      next = applyHousingType(state.input, action.payload);
      break;
    case 'TOGGLE_GROUP':
      next = toggleGroup(state.input, action.payload);
      break;
    case 'SET_CHOICE':
      next = setChoice(state.input, action.payload.groupId, action.payload.choice);
      break;
    case 'SET_QTY':
      next = setQty(state.input, action.payload.groupId, action.payload.qtyId, action.payload.value);
      break;
    case 'SET_EXTRA':
      next = setExtra(state.input, action.payload.groupId, action.payload.extraId, action.payload.on);
      break;
    case 'LOAD_INPUT':
      next = action.payload;
      break;
    case 'RESET':
      next = createDefaultInput();
      break;
    default:
      return state;
  }
  return { input: next, output: calculate(next) };
}

export function useCalculator() {
  const [state, dispatch] = useReducer(calculatorReducer, initialState);
  const initialized = useRef(false);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const saved = loadSavedInput();
    // 주소에 평형이 있으면(?a=34 — 블로그 글 안 예산 칸에서 넘어올 때) 그 평형을 고른 상태로 연다(2026-12-22).
    // 저장된 선택은 그대로 두고 평형만 바꾼다. 새로고침 때 다시 덮어쓰지 않게 주소에서 a 는 지운다.
    const qa = areaFromQuery(window.location.search);
    if (qa) {
      dispatch({ type: 'LOAD_INPUT', payload: applyArea(saved ?? createDefaultInput(), qa) });
      const url = new URL(window.location.href);
      url.searchParams.delete('a');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    } else if (saved) dispatch({ type: 'LOAD_INPUT', payload: saved });
  }, []);

  useEffect(() => {
    if (!initialized.current) return;
    saveInput(state.input);
    saveHistory(state.output, state.input);
  }, [state.input, state.output]);

  return { state, dispatch };
}
