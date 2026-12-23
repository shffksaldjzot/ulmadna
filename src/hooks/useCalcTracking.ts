// ──────────────────────────────────────────────
// 홈 견적 계산기 행동 측정(2026-12-23) — 계산기 화면 코드는 그대로 두고, dispatch 를 한 겹 감싸서 잰다.
//
// 이벤트(전부 process: 'home' — 공정별 계산기의 calc_* 이벤트와 같은 이름 규칙)
//   calc_start        처음 손댄 순간(한 페이지뷰 한 번). place = 처음 만진 종류(area·housing·group·choice·qty·extra)
//   calc_adjust       켜고 끄기·선택지·수량·평형·연식 바꾸기. place = "종류:항목"(예: "extra:bathroom.waterproof")
//                     같은 place 는 한 페이지뷰에 한 번만, 연속 조작은 1.5초 쉬면 한꺼번에 보낸다(마지막 값).
//   calc_result_view  결과 금액 카드를 처음 본 것(한 번). pyeong(10평 단위), total_band(만원 구간), groups_on(켠 묶음 수)
// 바꾼 값은 adj_value(글자)로 보낸다 — GA4 에서 value 는 숫자(이벤트 값) 전용 예약 이름이라 피했다(2026-12-23).
// 금액·평형은 구간으로만 보내고, 입력한 견적서 제목 같은 글자는 보내지 않는다.
// ──────────────────────────────────────────────
'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { EstimateAction, EstimateInput, EstimateOutput } from '@/lib/calc-v2/types';
import { PRESET_AREAS } from '@/lib/calc-v2/areas';
import { pyeongBucket } from '@/lib/analytics';
import { onceInView, totalBand, trackBh } from '@/lib/behavior';
import type { TrackParams } from '@/lib/analytics';

const BATCH_MS = 1500;

/** 조작 하나 → [종류, place, 딸린 값] (측정 대상이 아니면 null) */
function describe(a: EstimateAction): [string, string, TrackParams] | null {
  switch (a.type) {
    case 'SET_AREA': {
      // 단추 평형이 아니면 직접입력
      const custom = !PRESET_AREAS.some((p) => p.pyeong === a.payload);
      return custom ? ['area', 'area_custom', { adj_value: pyeongBucket(a.payload) }] : ['area', 'area', { adj_value: pyeongBucket(a.payload) }];
    }
    case 'SET_HOUSING_TYPE':
      return ['housing', 'housing', { adj_value: a.payload }];
    case 'TOGGLE_GROUP':
      return ['group', `group:${a.payload}`, {}];
    case 'SET_CHOICE':
      return ['choice', `choice:${a.payload.groupId}`, { adj_value: a.payload.choice }];
    case 'SET_QTY':
      return ['qty', `qty:${a.payload.groupId}.${a.payload.qtyId}`, { adj_value: String(a.payload.value) }];
    case 'SET_EXTRA':
      return ['extra', `extra:${a.payload.groupId}.${a.payload.extraId}`, { on: a.payload.on }];
    default:
      return null; // 불러오기·초기화는 세지 않는다
  }
}

export function useCalcTracking(
  state: { input: EstimateInput; output: EstimateOutput },
  dispatch: React.Dispatch<EstimateAction>,
): React.Dispatch<EstimateAction> {
  const started = useRef(false);
  const pending = useRef(new Map<string, TrackParams>());
  const timer = useRef<number | null>(null);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state; // 결과를 본 순간의 값을 읽으려고 최신 상태를 들고 있는다
  }, [state]);

  const flush = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    for (const [place, p] of pending.current) trackBh('calc_adjust', { process: 'home', place, ...p });
    pending.current.clear();
  }, []);

  // 페이지를 떠나거나 화면이 가려지면 모아 둔 것을 바로 보낸다
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  const tracked = useCallback(
    (a: EstimateAction) => {
      dispatch(a);
      const d = describe(a);
      if (!d) return;
      const [kind, place, extra] = d;
      if (!started.current) {
        started.current = true;
        if (onceInView('calc_start:home')) trackBh('calc_start', { process: 'home', place: kind });
      }
      // 이미 보낸 항목은 건너뛰고, 모으는 중이면 마지막 값으로 바꾼다
      if (!pending.current.has(place) && !onceInView(`calc_adjust:${place}`)) return;
      pending.current.set(place, { kind, ...extra });
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, BATCH_MS);
    },
    [dispatch, flush],
  );

  // 결과 금액 카드를 처음 본 것 — 카드가 화면에 들어오면 한 번
  const total = state.output.total;
  useEffect(() => {
    if (total <= 0) return;
    const el = document.getElementById('result-card');
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (ents) => {
        if (!ents.some((x) => x.isIntersecting)) return;
        io.disconnect();
        if (!onceInView('calc_result_view:home')) return;
        const s = stateRef.current;
        trackBh('calc_result_view', {
          process: 'home',
          pyeong: pyeongBucket(s.input.basic.area),
          total_band: totalBand(s.output.total),
          groups_on: s.input.groups.filter((g) => g.enabled).length,
          started: started.current, // false = 지난번 저장된 견적을 열어서 본 것
        });
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [total > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  return tracked;
}
