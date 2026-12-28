'use client';

// 홈 견적 계산기 입력 패널
// 2026년 12월 22일: 기업 이윤율 입력을 없앴다(사용자가 알 수 없는 값. 결과에 "공과잡비·이윤 등" 한 줄로 대신한다).
//                   공정 목록을 새 묶음 목록(GroupList, 16개)으로 교체.
//                   등급 단추(기본·중급·고급)를 없앴다 — 자재는 묶음 안에서 실제 이름과 금액을 보고 고른다.

import { useState, useRef } from 'react';
import type { EstimateAction, EstimateInput, EstimateOutput } from '@/lib/calc-v2/types';
import { STORAGE_KEY } from '@/hooks/useCalculator';
import AreaSelector from './inputs/AreaSelector';
import TypeSelector from './inputs/TypeSelector';
import GroupList from './inputs/GroupList';

interface InputPanelProps {
  input: EstimateInput;
  output?: EstimateOutput;
  dispatch: React.Dispatch<EstimateAction>;
}

export default function InputPanel({ input, output, dispatch }: InputPanelProps) {
  const [showBasic, setShowBasic] = useState(true);
  const [allExpanded, setAllExpanded] = useState(false);
  const listRef = useRef<{ expandAll: () => void; collapseAll: () => void }>(null);

  const handleReset = () => {
    if (confirm('입력한 내용을 모두 초기화할까요?')) {
      localStorage.removeItem(STORAGE_KEY);
      dispatch({ type: 'RESET' });
    }
  };

  const handleToggleAll = () => {
    if (allExpanded) listRef.current?.collapseAll();
    else listRef.current?.expandAll();
    setAllExpanded(!allExpanded);
  };

  // 2026-09-15 형아 지시(추가): lg:m-2(바깥 여백)를 없애서 이 패널의 바깥 가장자리가
  // page.tsx의 공용 Container 가장자리와 정확히 같은 x에 오게 한다(폭·안쪽 여백은 그대로).
  return (
    <div className="bg-white border-r border-gray-100 lg:rounded-2xl lg:border lg:shadow-sm">
      <div className="p-4 lg:p-8">
        {/* Step 01 + 초기화 같은 라인 */}
        <div className="flex items-center justify-between mb-4 lg:mb-6">
          <button onClick={() => setShowBasic(!showBasic)} className="flex items-center gap-2">
            <span className="text-[10px] text-gold tracking-widest font-medium">Step 01.</span>
            <span className="text-base font-bold text-brown">기본 공간 정보</span>
            <span className="text-xs text-gray-300 lg:hidden">{showBasic ? '▲' : '▼'}</span>
          </button>
          <button
            onClick={handleReset}
            className="text-xs text-gray-400 hover:text-danger border border-gray-200 hover:border-danger/30 px-3 py-1.5 rounded-lg transition-colors"
          >
            초기화
          </button>
        </div>

        {/* 기본 공간 정보: 평형 → 연식 */}
        {/* data-dwell: 구역별 머문 시간(DwellTracker) — 평형·연식 고르는 곳 */}
        <div className={`mb-8 ${showBasic ? '' : 'hidden'} lg:block`} data-dwell="basic" data-dwell-title="평형·연식">
          <div className="space-y-5">
            <AreaSelector value={input.basic.area} onChange={v => dispatch({ type: 'SET_AREA', payload: v })} />
            <TypeSelector value={input.basic.housingType} onChange={v => dispatch({ type: 'SET_HOUSING_TYPE', payload: v })} />
          </div>
        </div>

        {/* Step 02 + 모두 펼치기/접기
            평형이 정해지기 전에는 숨긴다(2026-12-28) — 평형 0 으로 계산된 틀린 금액이 보이지 않게 */}
        <div className={input.basic.area > 0 ? '' : 'hidden'}>
          <div className="flex items-center justify-between mb-4 lg:mb-6">
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-gold tracking-widest font-medium">Step 02.</span>
              <span className="text-base font-bold text-brown">공정 세부 선택</span>
              <span className="text-[10px] text-gray-400">부가세 전</span>
            </div>
            {/* 2026-10-29: tap-44 — 글자(11px) 그대로, 누르는 자리만 44px */}
            <button onClick={handleToggleAll} className="tap-44 text-[11px] text-gray-400 hover:text-gold transition-colors">
              {allExpanded ? '모두 접기' : '모두 펼치기'}
            </button>
          </div>

          <GroupList ref={listRef} input={input} output={output} dispatch={dispatch} />
        </div>
      </div>
    </div>
  );
}
