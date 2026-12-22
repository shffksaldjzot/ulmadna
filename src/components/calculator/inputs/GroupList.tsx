'use client';

// 공정 묶음 목록(홈 견적 계산기 Step 02) — 2026년 12월 22일 새로 만듦
//
// 예전 ProcessToggles(공정 21줄, 품목마다 칩·라디오·스위치·수량이 뒤섞임)를 대신한다.
// 조작 모양은 세 가지뿐이다.
//   ① 고르는 것 = 나란한 단추 한 줄(묶음마다 최대 한 가지, 싼 것부터)
//   ② 수량     = − 숫자 + (평형에서 자동으로 잡히고, 필요할 때만 고친다)
//   ③ 항목     = 켜고 끄기(포함 항목은 켜진 채로, 선택 항목은 꺼진 채로 시작)
// 금액·선택지·수량 규칙은 전부 단가표(src/data/calc-v2/pricebook.json)에서 온다.

import { useState, forwardRef, useImperativeHandle, Fragment } from 'react';
import type { EstimateAction, EstimateInput, EstimateOutput, Group, GroupState } from '@/lib/calc-v2/types';
import { currentChoice, currentQty, evalAmount, isExtraOn, isSumGroup, pricebook } from '@/lib/calc-v2/engine';
import AdSlot from '@/components/ads/AdSlot';
import CalcIcon from '../icons';

/** 원 → "38만" / "1,156만" */
function man(v: number): string {
  return `${Math.round(v / 10000).toLocaleString('ko-KR')}만`;
}

/** 출처 한 줄(묶음 맨 아래 작은 글씨) */
function basisText(group: Group): string {
  const kinds = [group.baseSource, ...(group.choice?.options.map(o => o.source) ?? []), ...group.extras.map(x => x.source)]
    .filter(Boolean)
    .map(s => s!.kind);
  const allKept = kinds.length > 0 && kinds.every(k => k === 'kept');
  return allKept ? '기존 단가' : `실제 견적 ${group.n.toLocaleString('ko-KR')}건 기준`;
}

// ── 켜고 끄기(묶음 머리줄·항목 공용) ──
function Switch({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onChange}
      // tap-44: 보이는 크기(36×20)는 그대로, 누르는 자리만 44px
      className={`tap-44 flex-none w-9 h-5 rounded-full transition-colors ${on ? 'bg-accent' : 'bg-gray-300'}`}
    >
      <span className={`block w-4 h-4 bg-white rounded-full shadow transition-transform ${on ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
    </button>
  );
}

// ── 고르는 것: 나란한 단추 한 줄 ──
function ChoiceRow({ group, selected, onPick }: { group: Group; selected: string | null; onPick: (id: string) => void }) {
  const options = group.choice!.options;
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={group.choice!.label}>
      {options.map(o => {
        const active = o.id === selected;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onPick(o.id)}
            className={`min-h-[48px] px-2 py-1.5 rounded-lg border text-center transition-colors ${
              active ? 'bg-accent border-accent text-white' : 'bg-white border-gray-200 text-gray-700 hover:border-gold'
            }`}
          >
            <span className="block text-[13px] font-semibold leading-tight">{o.label}</span>
            {o.hint ? <span className={`block text-[10px] leading-tight mt-0.5 ${active ? 'text-white/75' : 'text-gray-400'}`}>{o.hint}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

// ── 수량: − 숫자 + ──
function QtyRow({ label, unit, value, step, min, max, onChange }: {
  label: string; unit: string; value: number; step: number; min: number; max: number; onChange: (v: number) => void;
}) {
  const btn = 'w-8 h-8 rounded-full border border-gray-200 text-brown text-base leading-none flex items-center justify-center hover:border-gold disabled:opacity-30';
  return (
    <div className="flex items-center justify-between h-11">
      <span className="text-[13px] text-gray-700">{label}</span>
      <div className="flex items-center gap-2">
        <button type="button" className={btn} aria-label={`${label} 줄이기`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>−</button>
        <span className="w-12 text-center text-[13px] font-semibold text-brown">{value}{unit}</span>
        <button type="button" className={btn} aria-label={`${label} 늘리기`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>+</button>
      </div>
    </div>
  );
}

// ── 묶음 한 개(펼친 안쪽) ──
function GroupBody({ group, st, area, grade, dispatch }: {
  group: Group; st: GroupState; area: number; grade: EstimateInput['basic']['grade']; dispatch: React.Dispatch<EstimateAction>;
}) {
  const choiceId = currentChoice(group, st, grade);
  const sum = isSumGroup(group);
  const included = group.extras.filter(x => x.included);
  const optional = group.extras.filter(x => !x.included);

  const extraRow = (x: Group['extras'][number]) => {
    const on = isExtraOn(group, x.id, st);
    return (
      <div key={x.id} className="flex items-center justify-between h-11">
        <span className={`text-[13px] ${on ? 'text-gray-700' : 'text-gray-400'}`}>{x.label}</span>
        <div className="flex items-center gap-3">
          <span className={`text-[12px] tabular-nums ${on ? 'text-brown font-medium' : 'text-gray-300'}`}>{man(evalAmount(x.amount, area))}</span>
          <Switch on={on} label={x.label} onChange={() => dispatch({ type: 'SET_EXTRA', payload: { groupId: group.id, extraId: x.id, on: !on } })} />
        </div>
      </div>
    );
  };

  return (
    <div className="px-4 pb-3 pt-3 border-t border-gray-100 space-y-3">
      {/* ① 고르는 것 */}
      {group.choice && (
        <ChoiceRow group={group} selected={choiceId} onPick={id => dispatch({ type: 'SET_CHOICE', payload: { groupId: group.id, choice: id } })} />
      )}

      {/* ② 수량 */}
      {group.qty.length > 0 && (
        <div>
          {group.qty.map(q => (
            <QtyRow
              key={q.id}
              label={q.label}
              unit={q.unit}
              step={q.step}
              min={q.min}
              max={q.max}
              value={currentQty(q, st, area)}
              onChange={v => dispatch({ type: 'SET_QTY', payload: { groupId: group.id, qtyId: q.id, value: v } })}
            />
          ))}
        </div>
      )}

      {/* ③ 항목: 포함(켜진 채로 시작) → 선택(꺼진 채로 시작) */}
      {included.length > 0 && (
        <div>
          {!sum && <p className="text-[10px] text-gray-400 tracking-wide">포함</p>}
          {included.map(extraRow)}
        </div>
      )}
      {optional.length > 0 && (
        <div>
          <p className="text-[10px] text-gray-400 tracking-wide">선택</p>
          {optional.map(extraRow)}
        </div>
      )}

      {/* 가격 근거 한 줄 */}
      <p className="text-[10px] text-gray-300">{basisText(group)}</p>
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
              <div className={`rounded-xl border overflow-hidden transition-colors ${on ? 'border-accent/15 bg-white shadow-sm' : 'border-gray-100 bg-gray-50/50'}`}>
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
                {open && <GroupBody group={group} st={st} area={input.basic.area} grade={input.basic.grade} dispatch={dispatch} />}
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
