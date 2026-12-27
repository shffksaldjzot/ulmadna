// ──────────────────────────────────────────────
// 도배·바닥재 계산기 행동 측정 — 어느 단계까지 갔고 무엇을 바꾸는지
//
//   calc_step_view  단계가 처음 열린 순간. place = "<공정>:<단계>"
//   calc_start      처음 손댄 순간(한 페이지뷰 한 번). place = "<공정>:<처음 만진 것>"
//   calc_adjust     값을 바꾼 것. place = "<공정>:<항목>", 같은 항목은 한 페이지뷰 한 번(1.5초 모아 마지막 값)
//
// 이름과 세는 규칙은 홈 계산기(components/calc-v2/useCalcTracking)와 같다. GA에 등록된 이름이 place 뿐이라
// 공정까지 place 에 붙여, 새로 등록하지 않아도 공정·단계가 바로 갈린다.
// 목록: docs/행동측정_20261223/이벤트목록.md
//
// 작성일: 2026년 12월 27일
// ──────────────────────────────────────────────

'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { TrackParams } from '@/lib/analytics';
import { onceInView, trackBh } from '@/lib/behavior';

type Process = 'flooring' | 'wallpaper';

/** 연속 조작을 모으는 시간 */
const BATCH_MS = 1500;

/** 단계가 처음 열릴 때 한 번 보낸다(같은 단계로 되돌아온 것은 다시 안 센다) */
export function useStepView(process: Process, step: string, mode: string, stepNo: number): void {
  useEffect(() => {
    if (!onceInView(`calc_step_view:${process}:${step}`)) return;
    trackBh('calc_step_view', { process, place: `${process}:${step}`, mode, step, step_no: stepNo });
  }, [process, step, mode, stepNo]);
}

/** 값을 바꿀 때 부르는 함수를 돌려준다 — adjust('baseboard', { on: true }) */
export function useCalcAdjust(process: Process): (item: string, value?: TrackParams) => void {
  const pending = useRef(new Map<string, TrackParams>());
  const timer = useRef<number | null>(null);

  const flush = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    for (const [item, value] of pending.current) {
      trackBh('calc_adjust', { process, place: `${process}:${item}`, kind: item, ...value });
    }
    pending.current.clear();
  }, [process]);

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

  return useCallback(
    (item, value = {}) => {
      if (onceInView(`calc_start:${process}`)) trackBh('calc_start', { process, place: `${process}:${item}` });
      // 이미 보낸 항목은 건너뛰고, 모으는 중이면 마지막 값으로 바꾼다
      if (!pending.current.has(item) && !onceInView(`calc_adjust:${process}:${item}`)) return;
      pending.current.set(item, value);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, BATCH_MS);
    },
    [process, flush],
  );
}
