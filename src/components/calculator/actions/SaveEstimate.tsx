'use client';

import { useState } from 'react';
import { trackBh } from '@/lib/behavior';
import type { EstimateInput as CalculatorInput, EstimateOutput as CalculatorOutput } from '@/lib/calc-v2/types';

interface SaveEstimateProps {
  input: CalculatorInput;
  output: CalculatorOutput;
  title?: string;
  /** 제목이 비어 alert가 뜬 직후 호출 — 부모가 title input으로 focus 이동시키는 용도 */
  onTitleRequired?: () => void;
}

export default function SaveEstimate({ input, output, title = '', onTitleRequired }: SaveEstimateProps) {
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    if (!title.trim()) {
      alert('견적서 제목을 입력해주세요.');
      // alert는 동기 모달이라 닫힌 직후 실행됨 → 부모가 title input에 focus 이동
      onTitleRequired?.();
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/estimates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input, output, title: title.trim() }),
      });

      if (res.status === 401) {
        if (confirm('로그인이 필요해요. 카카오로 간편 로그인하시겠어요?')) {
          window.location.href = '/login';
        }
        return;
      }

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(`저장 실패: ${err.error || res.status}`);
        return;
      }

      if (res.ok) {
        setSaved(true);
        trackBh('calc_cta_click', { process: 'home', target: 'save_done' }); // 내 견적서 저장 끝(2026-12-23)
        alert('견적이 저장되었어요! "내 견적서" 메뉴에서 확인할 수 있어요.');
        setTimeout(() => setSaved(false), 2000);
      } else {
        alert('저장에 실패했어요. 다시 시도해주세요.');
      }
    } catch {
      alert('저장 중 문제가 생겼어요. 다시 시도해주세요.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      onClick={handleSave}
      // 누른 횟수(GA, 루트 DataTrack 이 보냄). 저장이 실제로 끝난 것은 아래 save_done
      data-track="calc_cta_click" data-track-process="home" data-track-target="save"
      disabled={loading}
      className="flex-1 min-w-[140px] px-4 py-3 bg-white text-brown border border-brown rounded-lg text-sm font-medium hover:bg-cream transition-colors disabled:opacity-50"
    >
      {saved ? '저장 완료!' : '내 견적 저장하기'}
    </button>
  );
}
