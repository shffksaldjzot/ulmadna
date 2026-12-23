'use client';

// 공정 묶음 목록(홈 견적 계산기 Step 02) — 2026년 12월 22일 새로 만듦(2판: 세부 항목 전부 켜고 끄기)
//
// 묶음을 펼치면
//   ① 주요 선택 한 가지 = 나란한 단추 한 줄(실제 자재·제품 이름, 싼 것부터, 금액을 같이 적는다)
//   ② 수량             = − 숫자 + (평형에서 자동으로 잡히고, 필요할 때만 고친다)
//   ③ "세부 항목"      = 한 번 더 펼치면 켜고 끄는 목록(전부 같은 모양: 이름 · 근거 건수 · 금액 · 스위치)
// 금액·선택지·수량 규칙·기본 켜짐은 전부 단가표(src/data/calc-v2/pricebook.json)에서 온다.

import { useState, forwardRef, useImperativeHandle, Fragment } from 'react';
import type { EstimateAction, EstimateInput, EstimateOutput, Extra, Group, GroupState, PriceSource } from '@/lib/calc-v2/types';
import { currentChoice, currentQty, evalAmount, extraAmount, groupLine, isExtraOn, pricebook, ridersOf, tableQty, tableUnits } from '@/lib/calc-v2/engine';
import AdSlot from '@/components/ads/AdSlot';
import CalcIcon from '../icons';

/** 원 → "38만" / "1,156만" */
function man(v: number): string {
  return `${Math.round(v / 10000).toLocaleString('ko-KR')}만`;
}

/** 근거 한 마디: "실제 견적 101건" / "기존 단가" */
function basisOf(s: PriceSource | undefined): string {
  if (s?.kind === 'table') return '업체 단가표';
  if (!s || s.kind === 'kept' || !s.n) return '기존 단가';
  return `실제 견적 ${s.n.toLocaleString('ko-KR')}건`;
}

/** 묶음 맨 아래 작은 글씨 */
function groupBasis(group: Group, choiceId: string | null = null): string {
  if (group.table) return group.table.basis; // 시스템 에어컨: "업체 단가표 2종 기준 · 부가세·실외기 전원선 별도"
  // 고른 선택지의 근거가 건수 적음이면 그 선택지 근거를 적는다(바닥 타일: "실제 견적 7건 · 건수 적음", 2026-12-22)
  const os = group.choice?.options.find(o => o.id === choiceId)?.source;
  if (os?.thin && os.kind !== 'kept' && os.n) return `${basisOf(os)} · 건수 적음`;
  const kinds = [group.totalSource, ...(group.choice?.options.map(o => o.source) ?? []), ...group.extras.map(x => x.source)]
    .filter(Boolean)
    .map(s => s!.kind);
  const allKept = kinds.length > 0 && kinds.every(k => k === 'kept');
  return allKept ? '기존 단가' : `실제 견적 ${group.n.toLocaleString('ko-KR')}건 기준`;
}

// ── 켜고 끄기(묶음 머리줄·세부 항목 공용) ──
function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: () => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      // tap-44: 보이는 크기(36×20)는 그대로, 누르는 자리만 44px
      className={`tap-44 flex-none w-9 h-5 rounded-full transition-colors disabled:opacity-40 ${on ? 'bg-accent' : 'bg-gray-300'}`}
    >
      <span className={`block w-4 h-4 bg-white rounded-full shadow transition-transform ${on ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
    </button>
  );
}

// ── − 숫자 + (묶음 수량·세부 항목 수량 공용) ──
function Stepper({ label, unit, value, step, min, max, onChange }: {
  label: string; unit: string; value: number; step: number; min: number; max: number; onChange: (v: number) => void;
}) {
  const btn = 'w-7 h-7 rounded-full border border-gray-200 text-brown text-sm leading-none flex items-center justify-center hover:border-gold disabled:opacity-30';
  return (
    <div className="flex items-center gap-1 flex-none">
      <button type="button" className={btn} aria-label={`${label} 줄이기`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>−</button>
      <span className="w-10 text-center text-[13px] font-semibold text-brown tabular-nums">{value}{unit}</span>
      <button type="button" className={btn} aria-label={`${label} 늘리기`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>+</button>
    </div>
  );
}

// ── ① 주요 선택: 나란한 단추 한 줄(이름 · 보조 글씨 · 금액) ──
function ChoiceRow({ group, st, input, selected, onPick }: {
  group: Group; st: GroupState; input: EstimateInput; selected: string | null; onPick: (id: string) => void;
}) {
  const area = input.basic.area;
  const options = group.choice!.options;
  /** 단추에 적는 금액: 그 선택지를 골랐을 때 이 묶음의 금액. 선택지가 한 개당 값만 바꾸는 묶음(방문)은 "개당 44만" */
  // 업체 단가표 묶음(에어컨): 지금 대수가 표에 없는 제품군은 고를 수 없다(예: 7대는 삼성 무풍만)
  const units = group.table ? tableQty(group, st, area) : null;
  const missing = (optId: string) => !!group.table && !tableUnits(group.table, optId).includes(units!);
  const priceOf = (optId: string): string => {
    if (group.table) return missing(optId) ? '—' : man(groupLine(group, input, { ...st, choice: optId }).amount);
    const o = options.find(x => x.id === optId)!;
    if (!o.amount && typeof o.factor !== 'number' && !o.add) {
      const x = group.extras.find(e => e.amountByChoice?.[optId]);
      return x ? `${x.qty?.unit ?? '개'}당 ${man(evalAmount(x.amountByChoice![optId], area))}` : '';
    }
    return man(groupLine(group, input, { ...st, choice: optId }).amount);
  };
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={group.choice!.label}>
      {options.map(o => {
        const active = o.id === selected;
        const off = !active && missing(o.id);
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={off}
            onClick={() => onPick(o.id)}
            className={`min-h-[64px] px-2 py-2 rounded-lg border text-center transition-colors flex flex-col items-center justify-between gap-0.5 disabled:opacity-40 disabled:hover:border-gray-200 ${
              active ? 'bg-accent border-accent text-white' : 'bg-white border-gray-200 text-gray-700 hover:border-gold'
            }`}
          >
            <span className="block text-[13px] font-semibold leading-tight break-keep">{o.label}</span>
            {o.hint ? <span className={`block text-[10px] leading-tight break-keep ${active ? 'text-white/75' : 'text-gray-400'}`}>{o.hint}</span> : null}
            <span className={`block text-[12px] font-medium tabular-nums ${active ? 'text-white' : 'text-gold'}`}>{priceOf(o.id)}</span>
          </button>
        );
      })}
    </div>
  );
}

// ── ③ 세부 항목 한 줄: 이름(작은 근거) · [수량] · 금액 · 스위치 — 전부 같은 모양 ──
function ExtraRow({ x, on, amount, qty, disabled, onToggle }: {
  x: Extra; on: boolean; amount: number; qty?: React.ReactNode; disabled?: boolean; onToggle: () => void;
}) {
  return (
    <div className="flex items-center gap-2 h-12">
      <div className="flex-1 min-w-0">
        <p className={`text-[13px] leading-tight truncate ${on && !disabled ? 'text-gray-700' : 'text-gray-400'}`}>{x.label}</p>
        {/* 수량 단추가 같이 보일 때는 자리가 좁아 보조 글씨를 빼고 근거 건수만 적는다 */}
        <p className="text-[10px] leading-tight text-gray-300 truncate mt-0.5">{x.hint && !(on && !disabled && qty) ? `${x.hint} · ` : ''}{basisOf(x.source)}</p>
      </div>
      {on && !disabled ? qty : null}
      <span className={`w-[52px] text-right text-[12px] tabular-nums flex-none ${on && !disabled ? 'text-brown font-medium' : 'text-gray-300'}`}>{man(amount)}</span>
      <Switch on={on && !disabled} disabled={disabled} label={x.label} onChange={onToggle} />
    </div>
  );
}

// ── 묶음 한 개(펼친 안쪽) ──
function GroupBody({ group, input, dispatch }: { group: Group; input: EstimateInput; dispatch: React.Dispatch<EstimateAction> }) {
  const [showExtras, setShowExtras] = useState(false);
  const area = input.basic.area;
  const st = input.groups.find(g => g.id === group.id)!;
  const enabled = new Set(input.groups.filter(g => g.enabled).map(g => g.id));
  const choiceId = currentChoice(group, st);

  // 다른 묶음에서 붙어 온 항목(예: 배관·설비의 "욕실 방수") — 그 묶음이 꺼져 있을 때만 여기 보인다(금액도 이 묶음에 얹힌다)
  const riders = ridersOf(group.id).filter(r => !enabled.has(r.group.id));
  const total = group.extras.length + riders.length;
  const onCount = group.extras.filter(x => isExtraOn(x, st) && !(x.ridesWith && !enabled.has(x.ridesWith))).length
    + riders.filter(r => isExtraOn(r.extra, input.groups.find(g => g.id === r.group.id))).length;

  return (
    <div className="px-4 pb-3 pt-3 border-t border-gray-100 space-y-2">
      {/* ① 주요 선택 */}
      {group.choice && (
        <ChoiceRow
          group={group}
          st={st}
          input={input}
          selected={choiceId}
          onPick={id => dispatch({ type: 'SET_CHOICE', payload: { groupId: group.id, choice: id } })}
        />
      )}

      {/* ② 묶음 수량 */}
      {group.qty.map(q => {
        // 업체 단가표 묶음(에어컨): 고른 제품군의 표에 있는 대수 안에서만 움직인다
        const list = group.table?.qtyId === q.id ? tableUnits(group.table, choiceId) : null;
        return (
        <div key={q.id} className="flex items-center justify-between h-12">
          <span className="text-[13px] text-gray-700">{q.label}</span>
          <Stepper
            label={q.label}
            unit={q.unit}
            step={q.step}
            min={list?.length ? list[0] : q.min}
            max={list?.length ? list[list.length - 1] : q.max}
            value={list ? tableQty(group, st, area) : currentQty(q.id, q, st, area)}
            onChange={v => dispatch({ type: 'SET_QTY', payload: { groupId: group.id, qtyId: q.id, value: v } })}
          />
        </div>
        );
      })}

      {/* ③ 세부 항목 — 한 번 더 펼친다 */}
      {total > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowExtras(v => !v)}
            aria-expanded={showExtras}
            className="w-full flex items-center justify-between h-11 text-left"
          >
            <span className="text-[13px] font-semibold text-brown">세부 항목</span>
            <span className="flex items-center gap-1.5 text-[12px] text-gray-400 tabular-nums">
              {onCount}/{total}
              <CalcIcon name="down" size={14} className={`text-gray-300 transition-transform ${showExtras ? 'rotate-180' : ''}`} />
            </span>
          </button>
          {showExtras && (
            <div className="divide-y divide-gray-50">
              {group.extras.map(x => {
                const on = isExtraOn(x, st);
                const disabled = !!x.ridesWith && !enabled.has(x.ridesWith); // 붙어 다니는 묶음(욕실)이 꺼져 있으면 계산하지 않는다
                // 실내기 대수만큼 곱하는 항목(에어컨 UV)은 지금 대수를 넘긴다
                const count = x.qty ? currentQty(x.id, x.qty, st, area) : x.perQty ? (group.table?.qtyId === x.perQty ? tableQty(group, st, area) : currentQty(x.perQty, group.qty.find(q => q.id === x.perQty)!, st, area)) : undefined;
                return (
                  <ExtraRow
                    key={x.id}
                    x={x}
                    on={on}
                    disabled={disabled}
                    amount={extraAmount(x, area, choiceId, count)}
                    onToggle={() => dispatch({ type: 'SET_EXTRA', payload: { groupId: group.id, extraId: x.id, on: !on } })}
                    qty={x.qty ? (
                      <Stepper
                        label={x.label}
                        unit={x.qty.unit}
                        step={x.qty.step}
                        min={x.qty.min}
                        max={x.qty.max}
                        value={count!}
                        onChange={v => dispatch({ type: 'SET_QTY', payload: { groupId: group.id, qtyId: x.id, value: v } })}
                      />
                    ) : undefined}
                  />
                );
              })}
              {riders.map(r => {
                const on = isExtraOn(r.extra, input.groups.find(g => g.id === r.group.id));
                return (
                  <ExtraRow
                    key={`${r.group.id}-${r.extra.id}`}
                    x={r.extra}
                    on={on}
                    amount={extraAmount(r.extra, area, null)}
                    onToggle={() => dispatch({ type: 'SET_EXTRA', payload: { groupId: r.group.id, extraId: r.extra.id, on: !on } })}
                  />
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 가격 근거 한 줄 */}
      <p className="text-[10px] text-gray-300">{groupBasis(group, choiceId)}</p>
    </div>
  );
}

// 공정별 광고 자리(AD-P): 같은 광고 묶음(adGroup)이 이어지면 마지막 줄 뒤에 한 번만 둔다.
// AD_SLOTS[i] = i번째 묶음 뒤에 둘 광고 자리의 순번(없으면 -1). 단가표는 고정이라 한 번만 계산한다.
const AD_SLOTS: number[] = (() => {
  let seq = -1;
  return pricebook.groups.map((g, i, arr) => (arr[i + 1]?.adGroup !== g.adGroup ? ++seq : -1));
})();

interface Props {
  input: EstimateInput;
  output?: EstimateOutput;
  dispatch: React.Dispatch<EstimateAction>;
}

const GroupList = forwardRef<{ expandAll: () => void; collapseAll: () => void }, Props>(
  function GroupList({ input, output, dispatch }, ref) {
    const [openIds, setOpenIds] = useState<Set<string>>(new Set());
    const groups = pricebook.groups;

    useImperativeHandle(ref, () => ({
      expandAll: () => setOpenIds(new Set(groups.map(g => g.id))),
      collapseAll: () => setOpenIds(new Set()),
    }));

    const toggleOpen = (id: string) => {
      setOpenIds(prev => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
      });
    };

    return (
      <div className="space-y-2 max-w-full">
        {groups.map((group, i) => {
          const st = input.groups.find(g => g.id === group.id);
          if (!st) return null;
          const on = st.enabled;
          const open = on && openIds.has(group.id);
          const amt = output?.processes.find(p => p.id === group.id)?.amount ?? 0;

          return (
            <Fragment key={group.id}>
              {/* data-dwell: 묶음별로 화면에 보인 시간(DwellTracker, 2026-12-23) */}
              <div data-group={group.id} data-dwell={group.id} data-dwell-title={group.label} className={`rounded-xl border overflow-hidden transition-colors ${on ? 'border-accent/15 bg-white shadow-sm' : 'border-gray-100 bg-gray-50/50'}`}>
                {/* 머리줄: 그림 · 이름 · 금액 · 켜고 끄기 */}
                <div className="flex items-center gap-3 px-4 h-[52px]">
                  <button type="button" onClick={() => on && toggleOpen(group.id)} aria-expanded={open} className="flex items-center gap-2.5 flex-1 min-w-0 h-full text-left">
                    <CalcIcon name={group.icon} className={on ? 'text-brown flex-none' : 'text-gray-300 flex-none'} />
                    <span className={`text-sm font-semibold truncate ${on ? 'text-brown' : 'text-gray-400'}`}>{group.label}</span>
                    {on && <CalcIcon name="down" size={14} className={`flex-none text-gray-300 transition-transform ${open ? 'rotate-180' : ''}`} />}
                  </button>
                  {on && amt > 0 && <span className="text-sm font-bold text-gold tabular-nums flex-none">{man(amt)}원</span>}
                  <Switch
                    on={on}
                    label={group.label}
                    onChange={() => {
                      dispatch({ type: 'TOGGLE_GROUP', payload: group.id });
                      if (!on) setOpenIds(prev => new Set(prev).add(group.id)); // 켜면 바로 펼쳐서 무엇이 들어가는지 보이게
                    }}
                  />
                </div>
                {open && <GroupBody group={group} input={input} dispatch={dispatch} />}
              </div>
              {AD_SLOTS[i] >= 0 && <AdSlot id="AD-P" processGroup={group.adGroup} adPPageIndex={AD_SLOTS[i]} />}
            </Fragment>
          );
        })}
      </div>
    );
  },
);

export default GroupList;
