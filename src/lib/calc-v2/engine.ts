/**
 * 홈 견적 계산기 v2 — 계산 엔진
 *
 * 묶음 한 개의 금액 =
 *     기본 금액(또는 고른 선택지의 금액)
 *   + 수량을 바꾼 만큼(자동 수량은 기본 금액에 이미 들어 있음)
 *   − 끈 포함 항목
 *   + 켠 선택 항목
 *
 * 예상 금액 = 묶음 금액의 합(공사비) + 공과잡비·이윤 등(공사비 × 단가표의 비율). 부가세는 따로 적는다.
 * 연식 할인·기업 이윤 입력·예비비 합산은 없다(실제 견적으로 근거를 댈 수 없어 2026년 12월 22일에 뺌).
 *
 * 작성: 2026년 12월 22일
 */
import { pricebook, validation } from './pricebook';
import type {
  Amount,
  EstimateInput,
  EstimateOutput,
  Grade,
  Group,
  GroupState,
  HousingType,
  ProcessLine,
  Qty,
} from './types';

/** 금액식 계산: 고정 + 평당 × 평형 */
export function evalAmount(a: Amount | null | undefined, area: number): number {
  if (!a) return 0;
  return a.fixed + a.perPyeong * area;
}

/** 평형에서 자동으로 잡는 수량 */
export function autoQty(q: Qty, area: number): number {
  let v: number;
  if (q.auto.steps) {
    const hit = q.auto.steps.find(s => s.upTo === undefined || area <= s.upTo);
    v = hit ? hit.value : q.auto.steps[q.auto.steps.length - 1].value;
  } else {
    v = (q.auto.fixed ?? 0) + (q.auto.perPyeong ?? 0) * area;
  }
  // step 단위로 맞추고 범위 안으로
  const stepped = Math.round(v / q.step) * q.step;
  return Math.min(q.max, Math.max(q.min, stepped));
}

/** 지금 적용되는 선택지 id — 직접 고른 것 > 등급을 따르는 선택 > 묶음 기본값 */
export function currentChoice(group: Group, state: GroupState | undefined, grade: Grade): string | null {
  if (!group.choice) return null;
  const ids = group.choice.options.map(o => o.id);
  if (state?.choice && ids.includes(state.choice)) return state.choice;
  if (group.choice.gradeLinked && group.choice.byGrade) return group.choice.byGrade[grade];
  return group.choice.default;
}

/** 지금 적용되는 수량 — 직접 고친 값이 없으면 자동 */
export function currentQty(q: Qty, state: GroupState | undefined, area: number): number {
  const manual = state?.qty?.[q.id];
  if (typeof manual === 'number' && Number.isFinite(manual)) return Math.min(q.max, Math.max(q.min, manual));
  return autoQty(q, area);
}

/** 항목이 켜져 있는가 — 직접 바꾼 값이 없으면 포함 항목 = 켜짐, 선택 항목 = 꺼짐 */
export function isExtraOn(group: Group, extraId: string, state: GroupState | undefined): boolean {
  const x = group.extras.find(e => e.id === extraId);
  if (!x) return false;
  const manual = state?.extras?.[extraId];
  return typeof manual === 'boolean' ? manual : x.included;
}

/** 한 개당 값(선택지에 따라 다를 수 있음) */
function unitPriceOf(q: Qty, choiceId: string | null): number {
  if (typeof q.unitPrice === 'number') return q.unitPrice;
  return q.unitPrice[choiceId ?? ''] ?? q.unitPrice[q.baseChoice ?? ''] ?? 0;
}

/** 항목 합으로만 이뤄진 묶음인가(기본 금액·선택지 없이 켠 항목을 더하기만 하는 묶음: 확장·타일·수납가구·마감) */
export function isSumGroup(group: Group): boolean {
  return !group.base && !group.choice && group.qty.every(q => !q.inBase);
}

/** 묶음 한 개의 금액과 내역 */
export function calcGroup(group: Group, state: GroupState | undefined, area: number, grade: Grade): Omit<ProcessLine, 'percentage'> {
  const breakdown: { label: string; amount: number }[] = [];
  const picked: string[] = [];
  const choiceId = currentChoice(group, state, grade);
  const opt = group.choice?.options.find(o => o.id === choiceId) ?? null;
  const base = evalAmount(group.base, area);

  // 1) 기본 금액 또는 고른 선택지
  let total = 0;
  if (opt) {
    let main = base;
    if (opt.amount) main = evalAmount(opt.amount, area);
    else if (typeof opt.factor === 'number') main = base * opt.factor;
    else if (opt.add) main = base + evalAmount(opt.add, area);
    total += main;
    picked.push(opt.label);
    breakdown.push({ label: `${group.choice!.label} · ${opt.label}`, amount: Math.round(main) });
  } else if (group.base) {
    total += base;
    breakdown.push({ label: '기본 공사', amount: Math.round(base) });
  }

  // 2) 수량
  for (const q of group.qty) {
    const count = currentQty(q, state, area);
    const unit = unitPriceOf(q, choiceId);
    if (q.inBase) {
      // 기본 금액이 가정한 수량·선택지 기준에서 달라진 만큼만 더하고 뺀다
      const auto = autoQty(q, area);
      const baseUnit = typeof q.unitPrice === 'number' ? q.unitPrice : (q.unitPrice[q.baseChoice ?? ''] ?? unit);
      const delta = count * unit - auto * baseUnit;
      total += delta;
      if (delta !== 0) breakdown.push({ label: `${q.label} ${count}${q.unit}`, amount: Math.round(delta) });
    } else {
      const amt = count * unit;
      total += amt;
      breakdown.push({ label: `${q.label} ${count}${q.unit}`, amount: Math.round(amt) });
    }
    picked.push(`${q.label} ${count}${q.unit}`);
  }

  // 3) 포함·선택 항목
  const sum = isSumGroup(group);
  for (const x of group.extras) {
    const on = isExtraOn(group, x.id, state);
    const amt = evalAmount(x.amount, area);
    if (sum) {
      // 항목 합 묶음: 켠 항목을 그대로 더한다
      if (on) {
        total += amt;
        breakdown.push({ label: x.label, amount: Math.round(amt) });
        picked.push(x.label);
      }
    } else if (x.included && !on) {
      total -= amt;
      breakdown.push({ label: `${x.label} 제외`, amount: -Math.round(amt) });
    } else if (!x.included && on) {
      total += amt;
      breakdown.push({ label: x.label, amount: Math.round(amt) });
      picked.push(x.label);
    }
  }

  return {
    id: group.id,
    name: group.label,
    amount: Math.max(0, Math.round(total)),
    selectedOption: picked.join(' · '),
    fieldBreakdown: breakdown,
  };
}

/** 집 전체 공사 상태로 보는 기준: 이 묶음이 모두 켜져 있을 때만 범위 띠를 보여 준다 */
export const FULL_REMODEL_GROUP_IDS = ['demolition', 'bathroom', 'kitchen', 'wallpaper', 'flooring'];

/** 전체 계산 */
export function calculate(input: EstimateInput): EstimateOutput {
  const { area, grade } = input.basic;
  const lines: ProcessLine[] = [];
  if (area > 0) {
    for (const group of pricebook.groups) {
      const st = input.groups.find(g => g.id === group.id);
      if (!st?.enabled) continue;
      const r = calcGroup(group, st, area, grade);
      if (r.amount > 0) lines.push({ ...r, percentage: 0 });
    }
  }
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  if (subtotal > 0) lines.forEach(l => { l.percentage = Math.round((l.amount / subtotal) * 1000) / 10; });
  lines.sort((a, b) => b.amount - a.amount);

  const overheadRate = pricebook.meta.overheadRate;
  const overhead = Math.round(subtotal * overheadRate);
  const total = subtotal + overhead;
  const vat = Math.round(total * 0.1);
  const fullRemodel = FULL_REMODEL_GROUP_IDS.every(id => input.groups.find(g => g.id === id)?.enabled);

  return {
    subtotal,
    overhead,
    overheadRate,
    total,
    vat,
    totalWithVat: total + vat,
    perPyeong: area > 0 ? Math.round(total / area) : 0,
    processes: lines,
    range: fullRemodel && total > 0
      ? { low: Math.round(total * validation.range.p25), high: Math.round(total * validation.range.p75) }
      : null,
    fullRemodel,
  };
}

// ─── 입력 상태 만들기·바꾸기 ───

/** 빈 입력(평형을 고르기 전) */
export function createDefaultInput(grade: Grade = 'mid'): EstimateInput {
  return {
    v: 5,
    basic: { area: 0, housingType: 'over20', grade },
    groups: pricebook.groups.map(g => ({ id: g.id, enabled: false, qty: {}, extras: {} })),
  };
}

/** 연식에 맞춰 묶음을 켜고 끈다(금액은 깎지 않는다) */
export function enableDefaultGroups(input: EstimateInput, housingType: HousingType = input.basic.housingType): EstimateInput {
  return {
    ...input,
    basic: { ...input.basic, housingType },
    groups: input.groups.map(st => {
      const g = pricebook.groups.find(x => x.id === st.id);
      return g ? { ...st, enabled: g.defaultOn[housingType] } : st;
    }),
  };
}

/** 평형 바꾸기 — 처음 평형을 고를 때는 기본 묶음을 켠다. 직접 고친 수량은 그대로 둔다 */
export function applyArea(input: EstimateInput, area: number): EstimateInput {
  const next = { ...input, basic: { ...input.basic, area } };
  return input.basic.area === 0 && area > 0 ? enableDefaultGroups(next) : next;
}

/** 연식 바꾸기 — 평형을 이미 골랐으면 기본 켜짐 묶음을 다시 맞춘다 */
export function applyHousingType(input: EstimateInput, housingType: HousingType): EstimateInput {
  if (input.basic.area <= 0) return { ...input, basic: { ...input.basic, housingType } };
  return enableDefaultGroups(input, housingType);
}

/** 등급 바꾸기 — 등급을 따르는 선택만 바뀐다. 사용자가 직접 고른 선택·수량·항목은 그대로 둔다 */
export function applyGrade(input: EstimateInput, grade: Grade): EstimateInput {
  return { ...input, basic: { ...input.basic, grade } };
}

function mapGroup(input: EstimateInput, groupId: string, fn: (st: GroupState) => GroupState): EstimateInput {
  return { ...input, groups: input.groups.map(st => (st.id === groupId ? fn(st) : st)) };
}

export function toggleGroup(input: EstimateInput, groupId: string): EstimateInput {
  return mapGroup(input, groupId, st => ({ ...st, enabled: !st.enabled }));
}

export function setChoice(input: EstimateInput, groupId: string, choice: string): EstimateInput {
  return mapGroup(input, groupId, st => ({ ...st, choice }));
}

export function setQty(input: EstimateInput, groupId: string, qtyId: string, value: number): EstimateInput {
  return mapGroup(input, groupId, st => ({ ...st, qty: { ...st.qty, [qtyId]: value } }));
}

export function setExtra(input: EstimateInput, groupId: string, extraId: string, on: boolean): EstimateInput {
  return mapGroup(input, groupId, st => ({ ...st, extras: { ...st.extras, [extraId]: on } }));
}

export { pricebook, validation };
