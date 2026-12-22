/**
 * 공유 주소 만들기/읽기 — 평형·연식·등급과 켜고 끈 묶음만 담는다(세부 선택은 담지 않는다)
 * 2026년 12월 22일: 계산 엔진 v2(묶음 16개)에 맞춰 고침. 예전 주소의 공정 이름은 새 묶음으로 바꿔 읽는다.
 */

import type { EstimateInput } from '@/lib/calc-v2/types';
import { applyArea, createDefaultInput } from '@/lib/calc-v2/engine';

/** 예전 공유 주소에 들어 있던 공정 이름 → 새 묶음 이름 */
const LEGACY_ID: Record<string, string> = {
  lighting: 'electrical', door: 'woodwork', molding: 'woodwork', art_wall: 'woodwork', ceiling_work: 'woodwork',
  entrance_door: 'middledoor', furniture: 'storage', misc: 'finish', painting: 'finish',
};
const toNew = (id: string) => LEGACY_ID[id] ?? id;

export function encodeToUrl(input: EstimateInput): string {
  const params = new URLSearchParams();
  params.set('a', String(input.basic.area));
  params.set('h', input.basic.housingType);
  params.set('g', input.basic.grade);

  const onIds = input.groups.filter(p => p.enabled).map(p => p.id);
  const offIds = input.groups.filter(p => !p.enabled).map(p => p.id);
  if (offIds.length < onIds.length) params.set('off', offIds.join(','));
  else params.set('on', onIds.join(','));

  return `${window.location.origin}?${params.toString()}`;
}

export function decodeFromUrl(searchParams: URLSearchParams): EstimateInput | null {
  const area = searchParams.get('a');
  if (!area) return null;

  const h = searchParams.get('h');
  const g = searchParams.get('g');
  let input = createDefaultInput(g === 'basic' || g === 'premium' ? g : 'mid');
  input = { ...input, basic: { ...input.basic, housingType: h === 'under10' || h === 'ten20' ? h : 'over20' } };
  input = applyArea(input, parseInt(area) || 33);

  const onParam = searchParams.get('on');
  const offParam = searchParams.get('off');
  if (onParam) {
    const onIds = onParam.split(',').map(toNew);
    input = { ...input, groups: input.groups.map(p => ({ ...p, enabled: onIds.includes(p.id) })) };
  } else if (offParam) {
    const offIds = offParam.split(',').map(toNew);
    input = { ...input, groups: input.groups.map(p => ({ ...p, enabled: !offIds.includes(p.id) })) };
  }
  return input;
}
