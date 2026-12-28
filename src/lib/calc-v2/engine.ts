/**
 * 홈 견적 계산기 v2 — 계산 엔진
 *
 * [목적] 인테리어를 처음 하는 사람에게 예산과 기준(평균 견적)을 잡아 주는 계산기.
 *
 * 묶음 한 개의 금액 =
 *     기본 상태 금액(그 공정의 실제 견적 중앙값. 주요 선택을 바꾸면 그만큼 달라진다)
 *   + 묶음 수량을 바꾼 만큼(욕실 수 등)
 *   − 기본으로 켜진 세부 항목 중 끈 것 + 기본으로 꺼진 세부 항목 중 켠 것
 *   즉 뼈대 금액(= 공정 중앙값 − 기본 켜짐 항목 합)에 켠 항목을 더한 값이다.
 *   기본 상태 금액이 없는 묶음(타일·수납가구·마감·청소·확장·배관·설비)은 켠 항목의 합이다.
 *   업체 단가표 묶음(시스템 에어컨, 2026-12-22)은 표 한 칸(제품군 × 실내기 대수 × 평형) + 켠 세부 항목이다.
 *
 * 예상 금액 = 묶음 금액의 합(공사비) + 공과잡비·이윤 등(공사비 × 단가표의 비율). 부가세는 따로 계산한다(화면의 대표 금액은 부가세 포함 — vat.ts).
 * 연식 할인·기업 이윤 입력·예비비 합산·등급 단추는 없다(2026년 12월 22일 운영자 결정).
 *
 * 작성: 2026년 12월 22일
 */
import { pricebook, validation } from './pricebook';
import { vatOf } from './vat';
import type {
  Amount,
  EstimateInput,
  EstimateOutput,
  Extra,
  Group,
  GroupState,
  HousingType,
  PriceTable,
  ProcessLine,
  QtySpec,
  TableRow,
} from './types';

/** 금액식 계산: 고정 + 평당 × 평형 */
export function evalAmount(a: Amount | null | undefined, area: number): number {
  if (!a) return 0;
  return a.fixed + a.perPyeong * area;
}

/** 평형에서 자동으로 잡는 수량 */
export function autoQty(q: QtySpec, area: number): number {
  let v: number;
  if (q.auto.steps) {
    const hit = q.auto.steps.find(s => s.upTo === undefined || area <= s.upTo);
    v = hit ? hit.value : q.auto.steps[q.auto.steps.length - 1].value;
  } else {
    v = (q.auto.fixed ?? 0) + (q.auto.perPyeong ?? 0) * area;
  }
  const stepped = Math.round(v / q.step) * q.step; // step 단위로 맞춘다
  return Math.min(q.max, Math.max(q.min, stepped));
}

/** 지금 적용되는 선택지 id — 직접 고른 것이 없으면 묶음의 기본 선택지 */
export function currentChoice(group: Group, state: GroupState | undefined): string | null {
  if (!group.choice) return null;
  if (state?.choice && group.choice.options.some(o => o.id === state.choice)) return state.choice;
  return group.choice.default;
}

/** 지금 적용되는 수량(묶음 수량·세부 항목 수량 공용) — 직접 고친 값이 없으면 자동 */
export function currentQty(id: string, q: QtySpec, state: GroupState | undefined, area: number): number {
  const manual = state?.qty?.[id];
  if (typeof manual === 'number' && Number.isFinite(manual)) return Math.min(q.max, Math.max(q.min, manual));
  return autoQty(q, area);
}

/** 세부 항목이 켜져 있는가 — 직접 바꾼 값이 없으면 항목의 기본값 */
export function isExtraOn(x: Extra, state: GroupState | undefined): boolean {
  const manual = state?.extras?.[x.id];
  return typeof manual === 'boolean' ? manual : x.defaultOn;
}

/** 세부 항목 금액(수량이 있으면 수량 × 한 개당 값). choiceId 에 따라 한 개당 값이 달라지는 항목이 있다(방문)
 *  perQty 항목(에어컨 UV)은 count = 묶음 수량(실내기 대수)을 넘겨야 곱해진다 — 안 넘기면 한 개당 값 */
export function extraAmount(x: Extra, area: number, choiceId: string | null, count?: number): number {
  const unit = evalAmount(x.amountByChoice?.[choiceId ?? ''] ?? x.amount, area);
  if (x.qty) return unit * (count ?? autoQty(x.qty, area));
  return x.perQty && typeof count === 'number' ? unit * count : unit;
}

// ─── 업체 단가표 묶음(시스템 에어컨) ───

/** 이 선택지로 고를 수 있는 수량 목록(작은 것부터). 표에 없는 대수는 고를 수 없다 */
export function tableUnits(table: PriceTable, choiceId: string | null): number[] {
  return [...new Set(table.rows.filter(r => r.choice === choiceId).map(r => r.units))].sort((a, b) => a - b);
}

/** 지금 적용되는 수량 — 직접 고친 값(없으면 평형 자동)이 이 선택지 표에 없으면 표 안의 가장 가까운 값(예전 저장분 대비) */
export function tableQty(group: Group, state: GroupState | undefined, area: number, choiceId: string | null = currentChoice(group, state)): number {
  const t = group.table!;
  const q = group.qty.find(x => x.id === t.qtyId)!;
  const want = currentQty(q.id, q, state, area);
  const list = tableUnits(t, choiceId);
  if (!list.length || list.includes(want)) return want;
  return list.reduce((best, u) => (Math.abs(u - want) < Math.abs(best - want) ? u : best), list[0]);
}

/** 표 한 칸: 같은 선택지·수량 안에서 이 평형에 맞는 줄(작은 upTo 부터, upTo 없는 줄은 그 위 전부) */
export function tableRow(table: PriceTable, choiceId: string | null, units: number, area: number): TableRow | null {
  const rows = table.rows
    .filter(r => r.choice === choiceId && r.units === units)
    .sort((a, b) => (a.upTo ?? Infinity) - (b.upTo ?? Infinity));
  return rows.find(r => r.upTo === undefined || area <= r.upTo) ?? rows[rows.length - 1] ?? null;
}

/** 묶음 수량 — 단가표 묶음이면 표에 있는 값으로, 아니면 그대로 */
function groupQty(group: Group, qId: string, state: GroupState | undefined, area: number): number {
  if (group.table?.qtyId === qId) return tableQty(group, state, area);
  const q = group.qty.find(x => x.id === qId)!;
  return currentQty(q.id, q, state, area);
}

/** 다른 묶음에 붙어 다니는 항목(예: 배관·설비의 "욕실 방수" → 욕실)의 목록: host 묶음 id → [{ 원래 묶음, 항목 }] */
export function ridersOf(hostId: string): { group: Group; extra: Extra }[] {
  const out: { group: Group; extra: Extra }[] = [];
  for (const g of pricebook.groups) for (const x of g.extras) if (x.ridesWith === hostId) out.push({ group: g, extra: x });
  return out;
}

/** 묶음 한 개의 금액과 내역. enabled = 지금 켜져 있는 묶음 id 모음(붙어 다니는 항목 판정용) */
export function calcGroup(group: Group, state: GroupState | undefined, area: number, enabled?: Set<string>): Omit<ProcessLine, 'percentage'> {
  const breakdown: { label: string; amount: number }[] = [];
  const picked: string[] = [];
  const choiceId = currentChoice(group, state);
  const opt = group.choice?.options.find(o => o.id === choiceId) ?? null;
  const hasTotal = !!group.total;

  // 1) 기본 상태 금액(또는 고른 선택지의 금액)
  let total = evalAmount(group.total, area);
  if (opt) {
    if (opt.amount) total = evalAmount(opt.amount, area);
    else if (typeof opt.factor === 'number') total *= opt.factor;
    else if (opt.add) total += evalAmount(opt.add, area);
    picked.push(opt.label);
  }
  // 뼈대 금액 = 기본 상태 금액 − 기본 켜짐 항목(자동 수량·기본 선택지 기준)
  let skeleton = total;
  if (hasTotal) {
    for (const x of group.extras) if (x.defaultOn) skeleton -= extraAmount(x, area, group.choice?.default ?? null);
  }
  if (hasTotal) {
    // 선택지가 금액을 바꾸는 묶음(도기·벽지·상판)은 뼈대 줄에 고른 것을 같이 적는다
    const changes = !!opt && (typeof opt.factor === 'number' || !!opt.add);
    breakdown.push({ label: changes ? `기본 공사 · ${opt!.label}` : '기본 공사', amount: Math.round(skeleton) });
  } else if (opt?.amount) {
    breakdown.push({ label: opt.label, amount: Math.round(total) });
  }
  let sum = hasTotal ? skeleton : (opt?.amount ? total : 0);
  // 업체 단가표 묶음: 표 한 칸(제품군 × 실내기 대수 × 평형)
  if (group.table) {
    const units = tableQty(group, state, area, choiceId);
    const row = tableRow(group.table, choiceId, units, area);
    sum = row?.price ?? 0;
    if (row) breakdown.push({ label: `${opt?.label ?? ''} ${units}대 · ${row.spec}`.trim(), amount: Math.round(row.price) });
  }

  // 2) 묶음 수량(욕실 수: 자동 수량에서 달라진 만큼만 / 에어컨 실내기: 대수 × 대당)
  for (const q of group.qty) {
    const count = groupQty(group, q.id, state, area);
    const amt = group.table?.qtyId === q.id ? 0 : q.inBase ? (count - autoQty(q, area)) * q.unitPrice : count * q.unitPrice;
    sum += amt;
    if (amt !== 0) breakdown.push({ label: `${q.label} ${count}${q.unit}`, amount: Math.round(amt) });
    picked.push(`${q.label} ${count}${q.unit}`);
  }

  // 3) 세부 항목 — 켠 것만 더한다
  for (const x of group.extras) {
    if (x.ridesWith && enabled && !enabled.has(x.ridesWith)) continue; // 붙어 다니는 묶음이 꺼져 있으면 계산하지 않는다
    if (!isExtraOn(x, state)) continue;
    const count = x.qty ? currentQty(x.id, x.qty, state, area) : x.perQty ? groupQty(group, x.perQty, state, area) : undefined;
    const amt = extraAmount(x, area, choiceId, count);
    sum += amt;
    const kind = x.amountByChoice && opt ? `(${opt.label})` : ''; // 방문: 고른 방식(문틀까지 교체 등)을 같이 적는다
    const per = x.perQty ? group.qty.find(q => q.id === x.perQty) : undefined;
    breakdown.push({ label: x.qty ? `${x.label}${kind} ${count}${x.qty.unit}` : per ? `${x.label} ${count}${per.unit}` : x.label, amount: Math.round(amt) });
    if (!x.defaultOn) picked.push(x.label);
  }

  return {
    id: group.id,
    name: group.label,
    amount: Math.max(0, Math.round(sum)),
    selectedOption: picked.join(' · '),
    fieldBreakdown: breakdown,
  };
}

/**
 * 화면·합계가 쓰는 묶음 금액: calcGroup 에 "붙어 온 항목"을 더한 것.
 * 붙어 다니는 항목(배관·설비의 욕실 방수)은 원래 묶음(설비)이 꺼져 있으면 이 묶음(욕실) 금액에 얹는다 — 설비를 꺼도 욕실 방수가 빠지지 않게.
 * stOverride = 이 묶음의 상태만 바꿔서 볼 때(선택지 단추에 "고르면 얼마"를 적을 때)
 */
export function groupLine(group: Group, input: EstimateInput, stOverride?: GroupState): Omit<ProcessLine, 'percentage'> {
  const { area } = input.basic;
  const enabled = new Set(input.groups.filter(g => g.enabled).map(g => g.id));
  const r = calcGroup(group, stOverride ?? input.groups.find(g => g.id === group.id), area, enabled);
  for (const { group: from, extra } of ridersOf(group.id)) {
    if (enabled.has(from.id)) continue;
    if (!isExtraOn(extra, input.groups.find(g => g.id === from.id))) continue;
    const amt = Math.round(extraAmount(extra, area, null));
    r.amount += amt;
    r.fieldBreakdown.push({ label: extra.label, amount: amt });
  }
  return r;
}

/** 집 전체 공사 상태로 보는 기준: 이 묶음이 모두 켜져 있을 때만 범위 띠를 보여 준다 */
export const FULL_REMODEL_GROUP_IDS = ['demolition', 'bathroom', 'kitchen', 'wallpaper', 'flooring'];

/** 전체 계산 */
export function calculate(input: EstimateInput): EstimateOutput {
  const { area } = input.basic;
  const lines: ProcessLine[] = [];
  const enabled = new Set(input.groups.filter(g => g.enabled).map(g => g.id));
  if (area > 0) {
    for (const group of pricebook.groups) {
      if (!enabled.has(group.id)) continue;
      const r = groupLine(group, input);
      if (r.amount > 0) lines.push({ ...r, percentage: 0 });
    }
  }
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  if (subtotal > 0) lines.forEach(l => { l.percentage = Math.round((l.amount / subtotal) * 1000) / 10; });
  lines.sort((a, b) => b.amount - a.amount);

  const overheadRate = pricebook.meta.overheadRate;
  const overhead = Math.round(subtotal * overheadRate);
  const total = subtotal + overhead;
  const vat = vatOf(total);
  const fullRemodel = FULL_REMODEL_GROUP_IDS.every(id => enabled.has(id));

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
export function createDefaultInput(): EstimateInput {
  return {
    v: 5,
    basic: { area: 0, housingType: 'over20' },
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

/** 연식에 따라 기본 켜짐이 달라지는 묶음인가(지금 단가표에서는 철거·창호·배관·설비 셋) */
export function dependsOnHousing(groupId: string): boolean {
  const on = pricebook.groups.find(g => g.id === groupId)?.defaultOn;
  return !!on && on.under10 !== on.over20;
}

/**
 * 연식 바꾸기 — 연식이 좌우하는 묶음 가운데 사용자가 손대지 않은 것만 새 연식의 기본값으로 맞춘다(2026-12-28).
 * 나머지 묶음과 세부 선택은 그대로 둔다. 손댄 것 = 직접 만진 표시(touched)가 있거나,
 * 표시가 없어도(예전 저장분·공유 주소) 지금 상태가 이 연식의 기본값과 다른 것.
 */
export function applyHousingType(input: EstimateInput, housingType: HousingType): EstimateInput {
  const basic = { ...input.basic, housingType };
  if (input.basic.area <= 0) return { ...input, basic };
  return {
    ...input,
    basic,
    groups: input.groups.map(st => {
      const g = pricebook.groups.find(x => x.id === st.id);
      if (!g || !dependsOnHousing(st.id) || st.touched) return st;
      // 표시를 남겨야 연식을 되돌렸을 때도 직접 고친 것으로 남는다
      if (st.enabled !== g.defaultOn[input.basic.housingType]) return { ...st, touched: true as const };
      return { ...st, enabled: g.defaultOn[housingType] };
    }),
  };
}

/** 사용자가 직접 만졌다는 표시를 단다. 연식과 상관없는 묶음은 원래 바뀌지 않으므로 달지 않는다 */
function touch(st: GroupState): GroupState {
  return dependsOnHousing(st.id) ? { ...st, touched: true } : st;
}

/** 세부 선택을 고쳤을 때 — 꺼진 묶음은 뺀다(설비가 꺼진 채 욕실 안에서 "욕실 방수"를 만진 것은 설비를 만진 것이 아니다) */
function touchIfOn(st: GroupState): GroupState {
  return st.enabled ? touch(st) : st;
}

function mapGroup(input: EstimateInput, groupId: string, fn: (st: GroupState) => GroupState): EstimateInput {
  return { ...input, groups: input.groups.map(st => (st.id === groupId ? fn(st) : st)) };
}

export function toggleGroup(input: EstimateInput, groupId: string): EstimateInput {
  return mapGroup(input, groupId, st => touch({ ...st, enabled: !st.enabled }));
}

export function setChoice(input: EstimateInput, groupId: string, choice: string): EstimateInput {
  return mapGroup(input, groupId, st => touchIfOn({ ...st, choice }));
}

export function setQty(input: EstimateInput, groupId: string, qtyId: string, value: number): EstimateInput {
  return mapGroup(input, groupId, st => touchIfOn({ ...st, qty: { ...st.qty, [qtyId]: value } }));
}

export function setExtra(input: EstimateInput, groupId: string, extraId: string, on: boolean): EstimateInput {
  return mapGroup(input, groupId, st => touchIfOn({ ...st, extras: { ...st.extras, [extraId]: on } }));
}

export { pricebook, validation };
