/**
 * 홈 계산기 공유 주소 만들기/읽기
 *
 *   a = 평형 · h = 연식 · on 또는 off = 켠(끈) 묶음 · s = 직접 바꾼 세부 선택(2026-12-26 추가, 바꾼 것이 있을 때만)
 *   s 모양: 토막을 '-' 로 잇고 토막 안은 '.' 로 나눈다
 *     bathroom.c.import(주요 선택) · bathroom.q.baths.2(수량) · bathroom.x.waterproof.0(세부 항목 끔, 1=켬)
 *
 * 2026년 12월 22일: 계산 엔진 v2(묶음 16개)에 맞춰 고침.
 * 2026년 12월 26일: 받은 사람 화면이 보낸 사람과 같아지게 수리 — 세부 선택(s)을 담고, useCalculator 가 이 주소를 실제로 읽는다.
 *   예전 주소(등급 g 가 들어 있고 공정 21개 이름을 쓰던 것)는 저장분과 같은 변환(migrateV4)으로 연다.
 *   이상한 값(없는 묶음·선택지, 범위 밖 숫자)은 버리고 기본값을 쓴다.
 */

import type { EstimateInput, GroupState } from '@/lib/calc-v2/types';
import { applyArea, createDefaultInput, currentQty, pricebook } from '@/lib/calc-v2/engine';
import { migrateV4, normalizeHousing } from '@/lib/calc-v2/migrate';
import { areaFromQuery } from '@/lib/calc-v2/areas';

/** 예전(v4) 공정 이름 전부 — off 목록만 있는 옛 주소에서 "나머지는 켜짐"을 알아내는 데 쓴다 */
const V4_IDS = [
  'demolition', 'window', 'expansion', 'plumbing', 'electrical', 'lighting', 'aircon', 'door', 'molding', 'art_wall', 'ceiling_work',
  'entrance_door', 'bathroom', 'tile', 'kitchen', 'furniture', 'film', 'wallpaper', 'flooring', 'misc', 'painting',
];

/** 공유 주소에만 있는 칸 — 받은 사람이 값을 고치면 주소에서 지운다(a 는 블로그 예산 칸도 쓴다) */
export const SHARE_PARAM_KEYS = ['a', 'h', 'g', 'r', 'on', 'off', 's'] as const;

/** 묶음의 수량 칸 전부(묶음 수량 + 수량 있는 세부 항목) */
function qtySpecs(groupId: string) {
  const g = pricebook.groups.find(x => x.id === groupId);
  if (!g) return [];
  return [...g.qty.map(q => ({ id: q.id, spec: q })), ...g.extras.flatMap(x => (x.qty ? [{ id: x.id, spec: x.qty }] : []))];
}

function encodeDetails(input: EstimateInput): string {
  const out: string[] = [];
  for (const st of input.groups) {
    if (st.choice) out.push(`${st.id}.c.${st.choice}`);
    for (const { id, spec } of qtySpecs(st.id)) {
      // 계산에 실제로 쓰이는 값(범위 안으로 맞춘 값)을 적는다
      if (typeof st.qty[id] === 'number') out.push(`${st.id}.q.${id}.${currentQty(id, spec, st, input.basic.area)}`);
    }
    for (const [id, on] of Object.entries(st.extras)) out.push(`${st.id}.x.${id}.${on ? 1 : 0}`);
  }
  return out.join('-');
}

/** 세부 선택(s)을 읽어 얹는다. 단가표에 없는 이름·범위 밖 숫자는 그 토막만 버린다 */
function applyDetails(input: EstimateInput, s: string): EstimateInput {
  const groups = new Map<string, GroupState>(input.groups.map(g => [g.id, { ...g, qty: { ...g.qty }, extras: { ...g.extras } }]));
  for (const token of s.split('-')) {
    const [groupId, kind, id, ...rest] = token.split('.');
    const st = groups.get(groupId);
    const group = pricebook.groups.find(g => g.id === groupId);
    if (!st || !group) continue;
    const value = rest.join('.');
    if (kind === 'c' && group.choice?.options.some(o => o.id === id)) st.choice = id;
    else if (kind === 'q') {
      const spec = qtySpecs(groupId).find(q => q.id === id)?.spec;
      const n = Number(value);
      if (spec && value !== '' && Number.isFinite(n) && n >= spec.min && n <= spec.max) st.qty[id] = n;
    } else if (kind === 'x' && group.extras.some(x => x.id === id) && (value === '0' || value === '1')) st.extras[id] = value === '1';
  }
  return { ...input, groups: input.groups.map(g => groups.get(g.id)!) };
}

export function encodeToUrl(input: EstimateInput): string {
  const params = new URLSearchParams();
  params.set('a', String(input.basic.area));
  params.set('h', input.basic.housingType);

  const onIds = input.groups.filter(p => p.enabled).map(p => p.id);
  const offIds = input.groups.filter(p => !p.enabled).map(p => p.id);
  if (offIds.length < onIds.length) params.set('off', offIds.join(','));
  else params.set('on', onIds.join(','));

  const details = encodeDetails(input);
  if (details) params.set('s', details);

  return `${window.location.origin}?${params.toString()}`;
}

/**
 * 공유 주소 → 계산기 입력. 공유 주소가 아니거나(평형만 있는 블로그 예산 칸 링크 포함) 평형이 이상하면 null.
 */
export function decodeFromUrl(searchParams: URLSearchParams): EstimateInput | null {
  const area = areaFromQuery(searchParams.toString());
  if (!area) return null;
  const on = searchParams.get('on');
  const off = searchParams.get('off');
  const h = searchParams.get('h');
  if (on === null && off === null && h === null) return null;

  // 'new' = 맨 처음 판의 "신축". 나머지 예전 값(old10·old20·ten20)은 "10년 이상"으로 열린다
  const housingType = normalizeHousing(h === 'new' ? 'under10' : h);
  // 이 연식·평형을 처음 골랐을 때의 기본 상태
  const base = createDefaultInput();
  const input = applyArea({ ...base, basic: { ...base.basic, housingType } }, area);

  const isOn = on !== null;
  const ids = (on ?? off ?? '').split(',').filter(Boolean);
  const known = new Set(pricebook.groups.map(g => g.id));

  // 예전 주소: 등급(g)이 있거나 예전에만 있던 공정 이름이 들어 있다
  const onlyNew = ids.some(id => known.has(id) && !V4_IDS.includes(id));
  const onlyOld = ids.some(id => !known.has(id) && V4_IDS.includes(id));
  if (!onlyNew && (searchParams.has('g') || onlyOld)) {
    const listed = ids.filter(id => V4_IDS.includes(id));
    if (listed.length === 0 && (isOn || ids.length > 0)) return input;
    return migrateV4({ basic: { area, housingType }, processes: V4_IDS.map(id => ({ id, enabled: listed.includes(id) === isOn })) });
  }

  const listed = ids.filter(id => known.has(id));
  // off 가 빈 값이면 "끈 것이 없음 = 전부 켬"이다. 그 밖에 아는 이름이 하나도 없으면 기본 상태로 둔다
  const useList = listed.length > 0 || (off === '' && !isOn);
  const toggled = useList ? { ...input, groups: input.groups.map(p => ({ ...p, enabled: listed.includes(p.id) === isOn })) } : input;
  return applyDetails(toggled, searchParams.get('s') ?? '');
}
