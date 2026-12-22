/**
 * 저장된 입력을 새 구조(v5)로 맞추는 변환 규칙
 *
 * 대상: ① "내 견적서"에 저장된 견적(DB saved_estimates.input) ② 브라우저에 자동 저장된 입력(localStorage)
 * 예전 구조(v4)는 공정 21개 × 품목별 선택이었다. 새 구조는 묶음 16개 × (선택 한 가지 · 수량 · 켜고 끄기)다.
 *
 * 원칙
 *  - 평형·연식·등급, 켜고 끈 공정은 그대로 옮긴다(여러 공정이 한 묶음이 된 곳은 하나라도 켜져 있으면 켠다).
 *  - 예전에 "등급 기본값과 다르게" 직접 고른 것만 새 선택으로 옮긴다. 기본값 그대로였던 것은 새 등급 규칙을 따르게 둔다.
 *  - 기업 이윤·예비비는 버린다(새 계산에는 없다).
 *  - 알 수 없는 모양이면 null 을 돌려준다(화면은 빈 입력으로 시작).
 *
 * 작성: 2026년 12월 22일
 */
import { pricebook } from './pricebook';
import type { EstimateInput, Grade, GroupState, HousingType } from './types';

/** 예전(v4) 공정 한 개의 저장 모양 — 필요한 칸만 */
interface OldProcess {
  id: string;
  enabled?: boolean;
  count?: number;
  itemSelections?: Record<string, string>;
  itemToggles?: Record<string, boolean>;
  extraToggles?: Record<string, boolean>;
  demolitionIncluded?: boolean;
}
interface OldInput {
  basic?: { area?: number; housingType?: string; grade?: string };
  processes?: OldProcess[];
}

const GRADES: Grade[] = ['basic', 'mid', 'premium'];
const HOUSING: HousingType[] = ['under10', 'ten20', 'over20'];

/** 예전 등급 → 그 등급에서 자동으로 잡히던 옵션 키(공정별). 이것과 다르면 사용자가 직접 고른 것으로 본다 */
const OLD_DEFAULT: Record<string, Record<Grade, string>> = {
  flooring: { basic: 'basic', mid: 'mid', premium: 'high' },
  wallpaper: { basic: 'basic', mid: 'mid', premium: 'high' },
  window: { basic: 'mid', mid: 'mid', premium: 'high' },
  film: { basic: 'basic', mid: 'mid', premium: 'high' },
  door: { basic: 'basic', mid: 'mid', premium: 'high' },
  entrance_door: { basic: 'basic', mid: 'mid', premium: 'high' },
};

/** 예전 옵션 키 → 새 선택지 */
const CHOICE_MAP: Record<string, { group: string; map: Record<string, string> }> = {
  flooring: { group: 'flooring', map: { basic: 'vinyl', mid_low: 'vinyl', mid: 'vinyl', mid_high: 'wood', high_low: 'wood', high: 'wood', premium: 'wood', tile: 'tile' } },
  wallpaper: { group: 'wallpaper', map: { basic: 'silk', mid_low: 'silk', mid: 'silk', high: 'premium' } },
  window: { group: 'window', map: { mid: 'standard', high: 'premium', premium: 'standard' } },
  film: { group: 'film', map: { basic: 'entrance', mid: 'doors', high: 'window' } },
  door: { group: 'woodwork', map: { basic: 'leaf', mid: 'frame', high: 'frame' } },
  entrance_door: { group: 'middledoor', map: { basic: 'sliding3', mid: 'swing', high: 'swing', premium: 'swing' } },
};

/** 예전에 평형에서 자동으로 잡히던 수량(이것과 다르면 직접 고친 것) */
function oldDefaultCount(processId: string, area: number): number {
  if (processId === 'door') return area >= 45 ? 6 : area >= 39 ? 5 : 4;
  if (processId === 'aircon') return area >= 45 ? 5 : area >= 39 ? 4 : 3;
  if (processId === 'bathroom') return 2;
  return 1;
}

function isOldInput(raw: unknown): raw is OldInput {
  return !!raw && typeof raw === 'object' && Array.isArray((raw as OldInput).processes);
}

/** 예전(v4) 입력 → 새(v5) 입력 */
export function migrateV4(old: OldInput): EstimateInput {
  const area = Number(old.basic?.area) || 0;
  const grade = (GRADES.includes(old.basic?.grade as Grade) ? old.basic!.grade : 'mid') as Grade;
  const housingType = (HOUSING.includes(old.basic?.housingType as HousingType) ? old.basic!.housingType : 'over20') as HousingType;
  const P = new Map((old.processes ?? []).map(p => [p.id, p]));
  const on = (id: string) => !!P.get(id)?.enabled;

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

  // ② 직접 고른 선택(등급 기본값과 다를 때만)
  for (const [pid, rule] of Object.entries(CHOICE_MAP)) {
    const key = P.get(pid)?.itemSelections?.['__process__'];
    if (!key || key === OLD_DEFAULT[pid][grade]) continue;
    const mapped = rule.map[key];
    if (mapped) state[rule.group].choice = mapped;
  }

  // ③ 직접 고친 수량
  const cnt = (pid: string) => P.get(pid)?.count;
  if (on('door') && typeof cnt('door') === 'number' && cnt('door') !== oldDefaultCount('door', area)) state.woodwork.qty.doors = cnt('door')!;
  if (!on('door') && state.woodwork.enabled) state.woodwork.qty.doors = 0; // 방문은 껐고 몰딩·아트월만 켰던 경우
  if (on('bathroom') && typeof cnt('bathroom') === 'number' && cnt('bathroom') !== oldDefaultCount('bathroom', area)) state.bathroom.qty.baths = cnt('bathroom')!;
  if (on('aircon') && typeof cnt('aircon') === 'number' && cnt('aircon') !== oldDefaultCount('aircon', area)) state.aircon.qty.units = cnt('aircon')!;

  // ④ 켜고 끈 항목
  // 아트월·몰딩은 새 구조에서 방문·목공 기본 금액에 들어 있어 따로 옮기지 않는다(천장 공사만 "천장 정리"로)
  if (state.woodwork.enabled && on('ceiling_work')) state.woodwork.extras.ceiling = true;
  if (P.get('window')?.extraToggles?.['터닝도어']) state.window.extras.turning = true;
  const kt = P.get('kitchen')?.itemToggles ?? {};
  if (kt.island) state.kitchen.extras.island = true;
  if (kt.tall_cabinet) state.kitchen.extras.tall = true;
  if (kt.fridge_cabinet) state.kitchen.extras.fridge = true;
  if (state.finish.enabled) {
    const mt = P.get('misc')?.itemToggles ?? {};
    if (!on('painting')) state.finish.extras.coating = false;
    if (!on('misc') || mt.cleaning === false) state.finish.extras.cleaning = false;
    if (!on('misc') || mt.elevator_protect === false) state.finish.extras.protect = false;
  }

  return { v: 5, basic: { area, housingType, grade }, groups: pricebook.groups.map(g => state[g.id]) };
}

/** 새(v5) 입력을 지금 단가표에 맞게 다듬는다(없어진 묶음·선택지·항목은 버리고, 새로 생긴 묶음은 꺼진 채로 채운다) */
export function sanitizeV5(raw: EstimateInput): EstimateInput {
  const by = new Map((raw.groups ?? []).map(g => [g.id, g]));
  return {
    v: 5,
    basic: {
      area: Number(raw.basic?.area) || 0,
      housingType: HOUSING.includes(raw.basic?.housingType) ? raw.basic.housingType : 'over20',
      grade: GRADES.includes(raw.basic?.grade) ? raw.basic.grade : 'mid',
    },
    groups: pricebook.groups.map(g => {
      const st = by.get(g.id);
      const qty: Record<string, number> = {};
      const extras: Record<string, boolean> = {};
      for (const q of g.qty) {
        const v = st?.qty?.[q.id];
        if (typeof v === 'number' && Number.isFinite(v)) qty[q.id] = v;
      }
      for (const x of g.extras) {
        const v = st?.extras?.[x.id];
        if (typeof v === 'boolean') extras[x.id] = v;
      }
      const choice = st?.choice && g.choice?.options.some(o => o.id === st.choice) ? st.choice : undefined;
      return { id: g.id, enabled: !!st?.enabled, ...(choice ? { choice } : {}), qty, extras };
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
