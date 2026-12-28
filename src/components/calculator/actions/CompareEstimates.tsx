'use client';

// 이전 견적과 비교하기 — 단추와 비교 창(2026-12-28 ResultPanel 에서 떼어 냄)
//  - 비교 대상은 이 기기의 최근 기록(lib/calc-v2/history.ts) 가운데 지금 견적과 내용이 다른 것. 하나도 없으면 단추가 없다.
//  - 금액은 부가세 포함, 공정별 차이만 부가세 전(공정 금액 줄과 같은 기준).
//  - 창은 body 에 바로 그린다(결과 칸 안에 두면 상단바·하단 탭이 창 위로 비친다). Esc·바깥 누르기로 닫힌다.

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { EstimateInput, EstimateOutput } from '@/lib/calc-v2/types';
import { parseHistory, previousEstimates, readHistoryRaw, subscribeHistory, type HistorySnapshot } from '@/lib/calc-v2/history';
import { normalizeHousing } from '@/lib/calc-v2/migrate';
import { perPyeongWithVat, toMan, withVat } from '@/lib/calc-v2/vat';
import CalcIcon from '../icons';

const n = (v: number) => v.toLocaleString('ko-KR');
/** 차이 금액: +는 직접 붙인다 */
const signed = (v: number) => `${v > 0 ? '+' : ''}${n(v)}`;
const housingLabel = (h: string) => (normalizeHousing(h) === 'under10' ? '10년 미만' : '10년 이상');

interface Props {
  input: EstimateInput;
  output: EstimateOutput;
}

export default function CompareEstimates({ input, output }: Props) {
  const [open, setOpen] = useState(false);
  const raw = useSyncExternalStore(subscribeHistory, readHistoryRaw, () => '');
  const previous = useMemo(() => previousEstimates(parseHistory(raw), input.basic.area, output), [raw, input.basic.area, output]);

  if (previous.length === 0) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-track="calc_cta_click" data-track-process="home" data-track-target="compare"
        className="w-full py-3 text-sm font-medium text-brown bg-white border border-brown/20 rounded-2xl hover:bg-cream transition-colors"
      >
        이전 견적과 비교하기
      </button>
      {open && createPortal(<CompareDialog area={input.basic.area} output={output} previous={previous} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function CompareDialog({ area, output, previous, onClose }: { area: number; output: EstimateOutput; previous: HistorySnapshot[]; onClose: () => void }) {
  // 비교할 것이 하나뿐이면 고르지 않아도 바로 보여 준다
  const [picked, setPicked] = useState<number | null>(previous.length === 1 ? 0 : null);
  const sel = picked === null ? null : previous[picked];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/40" onClick={onClose}>
      <div
        className="bg-white w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="견적 비교"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-brown">
            견적 비교 <span className="ml-1 text-[11px] font-medium text-gray-400">부가세 포함</span>
          </h3>
          <button type="button" onClick={onClose} aria-label="닫기" className="tap-44 text-gray-400 hover:text-gray-600"><CalcIcon name="close" size={18} /></button>
        </div>

        <div className="space-y-2" role="radiogroup" aria-label="이전 견적">
          {previous.map((h, i) => (
            <button
              key={h.timestamp}
              type="button"
              role="radio"
              aria-checked={picked === i}
              onClick={() => setPicked(i)}
              // 선택된 비교 대상 채움·테두리는 강조색(accent)으로 통일
              className={`w-full flex items-center justify-between gap-2 text-left px-3 min-h-11 rounded-xl border text-xs transition-all ${
                picked === i ? 'border-accent bg-accent/5 text-accent' : 'border-gray-100 text-gray-600 hover:border-gold/50'
              }`}
            >
              <span className="font-medium">
                {h.area}평 · {housingLabel(h.housingType)} · {n(toMan(withVat(h.total)))}만원
                {/* 계산 기준이 바뀌기 전 기록(이윤·예비비가 더해진 금액)은 따로 표시한다 */}
                {h.basis !== 2 && <span className="ml-2 text-[10px] text-gray-400 border border-gray-200 rounded px-1">예전 기준</span>}
              </span>
              <span className="text-gray-400 flex-none">{new Date(h.timestamp).toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
            </button>
          ))}
        </div>

        {sel && <Difference area={area} output={output} sel={sel} />}
      </div>
    </div>
  );
}

function Difference({ area, output, sel }: { area: number; output: EstimateOutput; sel: HistorySnapshot }) {
  // 보이는 만원 숫자끼리 뺀다 — 원 단위로 빼서 반올림하면 눈으로 뺀 값과 1만원 어긋날 수 있다
  const cur = { total: toMan(output.totalWithVat), pp: toMan(perPyeongWithVat(output.total, area)) };
  const old = { total: toMan(withVat(sel.total)), pp: toMan(perPyeongWithVat(sel.total, sel.area)) };
  const diff = cur.total - old.total;

  // 공정별 차이(큰 것부터 다섯 줄)
  const now = new Map(output.processes.map((p) => [p.id, p]));
  const was = new Map(sel.processes.map((p) => [p.id, p]));
  const rows = [...new Set([...now.keys(), ...was.keys()])]
    .map((id) => {
      const current = toMan(now.get(id)?.amount ?? 0);
      const prev = toMan(was.get(id)?.amount ?? 0);
      return { id, name: now.get(id)?.name ?? was.get(id)?.name ?? id, current, prev, diff: current - prev };
    })
    .filter((r) => r.diff !== 0)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    .slice(0, 5);

  return (
    <div className="space-y-3 border-t border-gray-100 pt-3">
      {sel.basis !== 2 && (
        <p className="text-[11px] text-gray-400 bg-cream rounded-lg px-3 py-2">
          이 기록은 계산 기준이 바뀌기 전 것이라(이윤·예비비 포함, 예전 단가) 금액과 공정 이름이 지금과 다르게 보일 수 있어요.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-gray-50 rounded-xl p-3 text-center">
          <p className="text-[10px] text-gray-400 mb-1">이전 견적</p>
          <p className="text-lg font-bold text-gray-600 tabular-nums">{n(old.total)}만원</p>
          <p className="text-[10px] text-gray-400">평당 {n(old.pp)}만</p>
        </div>
        <div className="bg-cream/50 rounded-xl p-3 text-center">
          <p className="text-[10px] text-gray-400 mb-1">현재 견적</p>
          <p className="text-lg font-bold text-brown tabular-nums">{n(cur.total)}만원</p>
          <p className="text-[10px] text-gray-400">평당 {n(cur.pp)}만</p>
        </div>
      </div>

      <div className={`text-center py-2 rounded-xl ${diff > 0 ? 'bg-danger/5' : diff < 0 ? 'bg-safe/5' : 'bg-gray-50'}`}>
        <span className={`text-sm font-bold ${diff > 0 ? 'text-danger' : diff < 0 ? 'text-safe' : 'text-gray-500'}`}>{signed(diff)}만원</span>
        <span className="text-[10px] text-gray-400 ml-2">(평당 {signed(cur.pp - old.pp)}만)</span>
      </div>

      {rows.length > 0 && (
        <div>
          <p className="text-[10px] text-gray-400 mb-2">공정별 주요 차이 · 부가세 전</p>
          <div className="space-y-1.5">
            {rows.map((d) => (
              <div key={d.id} className="flex items-center justify-between text-xs">
                <span className="text-gray-600 truncate w-24">{d.name}</span>
                <div className="flex items-center gap-2 tabular-nums">
                  <span className="text-gray-400 w-16 text-right">{n(d.prev)}만</span>
                  <span className="text-gray-300">→</span>
                  <span className="text-brown w-16 text-right">{n(d.current)}만</span>
                  <span className={`w-14 text-right font-medium ${d.diff > 0 ? 'text-danger' : 'text-safe'}`}>{signed(d.diff)}만</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
