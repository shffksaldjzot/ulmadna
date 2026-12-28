/**
 * 저장된 입력을 새 구조(v5)로 맞추는 변환 규칙
 *
 * 대상: ① "내 견적서"에 저장된 견적(DB saved_estimates.input) ② 브라우저에 자동 저장된 입력(localStorage)
 * 예전 구조(v4)는 공정 21개 × 품목별 선택 + 등급(기본·중급·고급)이었다.
 * 새 구조는 묶음 16개 × (주요 선택 한 가지 · 수량 · 세부 항목 켜고 끄기)이고 등급 단추가 없다.
 *
 * 원칙
 *  - 평형·연식, 켜고 끈 공정은 그대로 옮긴다(여러 공정이 한 묶음이 된 곳은 하나라도 켜져 있으면 켠다).
 *  - 예전에 골라 둔 자재(등급에서 자동으로 잡힌 것 포함)는 가장 가까운 새 선택지로 옮긴다. 저장 당시 내용을 그대로 보여 주기 위해서다.
 *  - 예전에 켜 둔 품목 가운데 새 세부 항목에 대응되는 것은 켠 채로 옮긴다.
 *  - 기업 이윤·예비비·등급은 버린다(새 계산에는 없다). 금액은 새 기준으로 다시 계산된다.
 *  - 알 수 없는 모양이면 null 을 돌려준다(화면은 빈 입력으로 시작).
 *
 * 작성: 2026년 12월 22일
 */
import { pricebook } from './pricebook';
import type { EstimateInput, GroupState, HousingType } from './types';

/** 예전(v4) 공정 한 개의 저장 모양 — 필요한 칸만 */
interface OldProcess {
  id: string;
  enabled?: boolean;
  count?: number;
  itemSelections?: Record<string, string>;
  itemToggles?: Record<string, boolean>;
  extraToggles?: Record<string, boolean>;
}
interface OldInput {
  basic?: { area?: number; housingType?: string; grade?: string };
  processes?: OldProcess[];
}

/** 연식은 두 가지(10년 미만 / 10년 이상, 2026-12-22). 예전 "10~20년"(ten20)·"20년 이상"은 "10년 이상"(over20)으로 연다 */
export function normalizeHousing(h: unknown): HousingType {
  return h === 'under10' ? 'under10' : 'over20';
}

/** 예전 옵션 키 → 새 선택지 */
const CHOICE_MAP: Record<string, { group: string; map: Record<string, string> }> = {
  demolition: { group: 'demolition', map: { partial: 'partial', full: 'full' } },
  flooring: { group: 'flooring', map: { basic: 'vinyl', mid_low: 'vinyl', mid: 'vinyl', mid_high: 'wood', high_low: 'wood', high: 'wood', premium: 'wood', tile: 'tile' } },
  wallpaper: { group: 'wallpaper', map: { basic: 'silk', mid_low: 'silk', mid: 'silk', high: 'diamant' } },
  window: { group: 'window', map: { mid: 'kcc', high: 'lx', premium: 'kcc' } },
  film: { group: 'film', map: { basic: 'entrance', mid: 'doors', high: 'window' } },
  door: { group: 'woodwork', map: { basic: 'leaf', mid: 'frame', high: 'frame' } },
  entrance_door: { group: 'middledoor', map: { basic: 'sliding3', mid: 'swing', high: 'swing', premium: 'swing' } },
  // 예전 에어컨 선택지: mid = 삼성 기본형, high = LG 기본형 → 업체 단가표의 제품군(2026-12-22)
  aircon: { group: 'aircon', map: { basic: 'samsung_std', mid: 'samsung_std', high: 'lg_premium', premium: 'lg_premium' } },
};

function isOldInput(raw: unknown): raw is OldInput {
  return !!raw && typeof raw === 'object' && Array.isArray((raw as OldInput).processes);
}

/** 예전(v4) 입력 → 새(v5) 입력 */
export function migrateV4(old: OldInput): EstimateInput {
  const area = Number(old.basic?.area) || 0;
  const housingType = normalizeHousing(old.basic?.housingType);
  const P = new Map((old.processes ?? []).map(p => [p.id, p]));
  const on = (id: string) => !!P.get(id)?.enabled;
  const tog = (id: string) => P.get(id)?.itemToggles ?? {};

  const state: Record<string, GroupState> = {};
  for (const g of pricebook.groups) state[g.id] = { id: g.id, enabled: false, qty: {}, extras: {} };

  // ① 켜고 끈 공정
  state.demolition.enabled = on('demolition');
  state.window.enabled = on('window');
  state.expansion.enabled = on('expansion');
  state.plumbing.enabled = on('plumbing');
  state.electrical.enabled = on('electrical') || on('lighting');
  state.aircon.enabled = on('aircon');
  state.woodwork.enabled = on('door') || on('molding') || on('art_wall') || on('ceiling_work');
  state.middledoor.enabled = on('entrance_door');
  state.bathroom.enabled = on('bathroom');
  state.tile.enabled = on('tile');
  state.kitchen.enabled = on('kitchen');
  state.storage.enabled = on('furniture');
  state.film.enabled = on('film');
  state.wallpaper.enabled = on('wallpaper');
  state.flooring.enabled = on('flooring');
  state.finish.enabled = on('misc') || on('painting');

  // ② 골라 둔 자재·범위 → 가장 가까운 새 선택지
  for (const [pid, rule] of Object.entries(CHOICE_MAP)) {
    const key = P.get(pid)?.itemSelections?.['__process__'];
    const mapped = key ? rule.map[key] : undefined;
    if (mapped) state[rule.group].choice = mapped;
  }

  // ③ 수량
  const cnt = (pid: string) => P.get(pid)?.count;
  if (on('door') && typeof cnt('door') === 'number') state.woodwork.qty.doors = cnt('door')!;
  if (on('bathroom') && typeof cnt('bathroom') === 'number') state.bathroom.qty.baths = cnt('bathroom')!;
  // 실내기 대수는 2~7대(업체 단가표 범위)로 맞춘다
  if (on('aircon') && typeof cnt('aircon') === 'number') state.aircon.qty.units = Math.min(7, Math.max(2, cnt('aircon')!));

  // ④ 세부 항목
  if (state.woodwork.enabled) {
    if (!on('door')) state.woodwork.extras.doors = false;       // 방문은 껐고 몰딩·아트월만 켰던 경우
    if (!on('molding')) state.woodwork.extras.molding = false;
    if (on('art_wall')) state.woodwork.extras.artwall = true;
    if (on('ceiling_work')) state.woodwork.extras.ceiling = true;
    if (P.get('window')?.extraToggles?.['터닝도어']) state.woodwork.extras.turning = true;
    if (on('aircon') && P.get('aircon')?.extraToggles?.['에어컨 단내림 목공']) state.woodwork.extras.aircon_ceiling = true;
  }
  if (state.electrical.enabled) {
    const et = tog('electrical');
    const lt = tog('lighting');
    if (on('electrical')) {
      if (et.induction_line === false) state.electrical.extras.induction = false;
      if (et.downlight === false) state.electrical.extras.downlight = false;
      if (et.indirect_light !== false) state.electrical.extras.indirect = true; // 예전에는 간접조명이 기본으로 켜져 있었다
    }
    if (on('lighting') && lt.ceiling_fan !== false) state.electrical.extras.fan = true; // 예전에는 실링팬이 기본으로 켜져 있었다
  }
  if (state.kitchen.enabled) {
    const kt = tog('kitchen');
    if (kt.island) state.kitchen.extras.island = true;
    if (kt.tall_cabinet) state.kitchen.extras.tall = true;
    if (kt.fridge_cabinet) state.kitchen.extras.fridge = true;
  }
  if (state.plumbing.enabled) {
    const pt = tog('plumbing');
    if (pt.distributor) state.plumbing.extras.distributor = true;
    if (pt.masonry === false) state.plumbing.extras.zendai = false;
  }
  if (state.expansion.enabled) {
    // 예전 확장은 "방/거실/주방 중 하나 + 개소 수"였다
    const kind = P.get('expansion')?.itemSelections?.['__process__'];
    const n = Math.max(1, cnt('expansion') ?? 1);
    if (kind === 'room') {
      state.expansion.extras.living = false;
      state.expansion.extras.room = true;
      state.expansion.qty.room = n;
    } else if (kind === 'kitchen') {
      state.expansion.extras.living = false;
      state.expansion.extras.kitchen = true;
    } else if (n >= 2) {
      state.expansion.extras.room = true;
      state.expansion.qty.room = n - 1;
    }
  }
  if (state.finish.enabled) {
    const mt = tog('misc');
    if (!on('painting')) state.finish.extras.coating = false;
    if (!on('misc') || mt.cleaning === false) state.finish.extras.cleaning = false;
    if (!on('misc') || mt.elevator_protect === false) state.finish.extras.protect = false;
    if (on('misc')) {
      // 예전 부대비용은 전부 기본으로 켜져 있었다 — 끄지 않았다면 켠 채로 옮긴다
      if (mt.agreement !== false) state.finish.extras.permit = true;
      if (mt.silicone !== false) state.finish.extras.silicone = true;
      if (mt.material_transport !== false) state.finish.extras.ladder = true;
      if (mt.handy !== false) state.finish.extras.handy = true;
    }
  }

  return sanitizeV5({ v: 5, basic: { area, housingType }, groups: pricebook.groups.map(g => state[g.id]) });
}

/** 새(v5) 입력을 지금 단가표에 맞게 다듬는다(없어진 묶음·선택지·항목은 버리고, 새로 생긴 묶음은 꺼진 채로 채운다) */
export function sanitizeV5(raw: EstimateInput): EstimateInput {
  const by = new Map((raw.groups ?? []).map(g => [g.id, g]));
  return {
    v: 5,
    basic: {
      area: Number(raw.basic?.area) || 0,
      housingType: normalizeHousing(raw.basic?.housingType),
    },
    groups: pricebook.groups.map(g => {
      const st = by.get(g.id);
      const qty: Record<string, number> = {};
      const extras: Record<string, boolean> = {};
      const qtyIds = [...g.qty.map(q => q.id), ...g.extras.filter(x => x.qty).map(x => x.id)];
      for (const id of qtyIds) {
        const v = st?.qty?.[id];
        if (typeof v === 'number' && Number.isFinite(v)) qty[id] = v;
      }
      for (const x of g.extras) {
        const v = st?.extras?.[x.id];
        if (typeof v === 'boolean') extras[x.id] = v;
      }
      const choice = st?.choice && g.choice?.options.some(o => o.id === st.choice) ? st.choice : undefined;
      return { id: g.id, enabled: !!st?.enabled, ...(choice ? { choice } : {}), qty, extras, ...(st?.touched ? { touched: true as const } : {}) };
    }),
  };
}

/** 저장된 값(모양을 모름) → 새 입력. 알 수 없는 모양이면 null */
export function normalizeInput(raw: unknown): EstimateInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { v?: number; groups?: unknown };
  if (r.v === 5 && Array.isArray(r.groups)) return sanitizeV5(raw as EstimateInput);
  if (isOldInput(raw)) {
    // v4 표식: 공정마다 itemSelections 가 있다. 그보다 오래된(v3) 저장분은 버린다(예전 코드도 그랬다)
    const first = raw.processes?.[0];
    if (first && !('itemSelections' in first)) return null;
    return migrateV4(raw);
  }
  return null;
}
