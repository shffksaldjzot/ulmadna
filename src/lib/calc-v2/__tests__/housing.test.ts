// 연식을 바꿔도 직접 고친 선택이 남는지(2026-12-28)
import { describe, expect, it } from 'vitest';
import {
  applyArea, applyHousingType, createDefaultInput, dependsOnHousing, enableDefaultGroups, pricebook, setChoice, setExtra, setQty, toggleGroup,
} from '../engine';
import { normalizeInput } from '../migrate';
import type { EstimateInput } from '../types';

const fresh = (area = 34) => applyArea(createDefaultInput(), area);
const st = (i: EstimateInput, id: string) => i.groups.find(g => g.id === id)!;
const isOn = (i: EstimateInput, id: string) => st(i, id).enabled;
const onIds = (i: EstimateInput) => i.groups.filter(g => g.enabled).map(g => g.id);
const AGE = ['demolition', 'window', 'plumbing'];
/** 브라우저 저장 → 새로고침 복원 */
const reload = (i: EstimateInput) => normalizeInput(JSON.parse(JSON.stringify(i)))!;

describe('연식 바꾸기', () => {
  it('연식이 좌우하는 묶음은 철거·창호·배관·설비 셋이다', () => {
    expect(pricebook.groups.filter(g => dependsOnHousing(g.id)).map(g => g.id).sort()).toEqual([...AGE].sort());
  });

  it('아무것도 안 고쳤으면 그 연식의 기본 구성이 되고, 되돌리면 처음과 같다', () => {
    const young = applyHousingType(fresh(), 'under10');
    expect(onIds(young)).toEqual(onIds(enableDefaultGroups(fresh(), 'under10')));
    expect(applyHousingType(young, 'over20')).toEqual(fresh());
  });

  it('연식과 상관없는 묶음을 끄고 켠 것은 그대로 남는다', () => {
    let i = toggleGroup(toggleGroup(fresh(), 'film'), 'aircon');
    for (const h of ['under10', 'over20', 'under10'] as const) {
      i = applyHousingType(i, h);
      expect(isOn(i, 'film')).toBe(false);
      expect(isOn(i, 'aircon')).toBe(true);
      for (const id of AGE) expect(isOn(i, id), id).toBe(h === 'over20');
    }
  });

  it('자재·수량·세부 항목도 그대로 남는다', () => {
    let i = setChoice(fresh(), 'bathroom', 'import');
    i = setQty(i, 'bathroom', 'baths', 1);
    i = setExtra(i, 'electrical', 'indirect', true);
    const next = applyHousingType(i, 'under10');
    expect(st(next, 'bathroom')).toEqual(st(i, 'bathroom'));
    expect(st(next, 'electrical')).toEqual(st(i, 'electrical'));
  });

  it('직접 끈 창호는 연식을 오가도 꺼진 채이고, 손대지 않은 철거·설비만 바뀐다', () => {
    let i = applyHousingType(toggleGroup(fresh(), 'window'), 'under10');
    expect(AGE.map(id => isOn(i, id))).toEqual([false, false, false]);
    i = applyHousingType(i, 'over20');
    expect(isOn(i, 'window')).toBe(false);
    expect(isOn(i, 'demolition')).toBe(true);
    expect(isOn(i, 'plumbing')).toBe(true);
  });

  it('10년 미만에서 직접 켠 창호는 계속 켜져 있다', () => {
    let i = toggleGroup(applyHousingType(fresh(), 'under10'), 'window');
    i = applyHousingType(applyHousingType(i, 'over20'), 'under10');
    expect(isOn(i, 'window')).toBe(true);
    expect(isOn(i, 'demolition')).toBe(false);
  });

  it('켜진 창호의 세부를 고쳤으면 창호를 직접 만진 것으로 본다', () => {
    const w = pricebook.groups.find(g => g.id === 'window')!;
    const i = setChoice(fresh(), 'window', w.choice!.options.find(o => o.id !== w.choice!.default)!.id);
    expect(isOn(applyHousingType(i, 'under10'), 'window')).toBe(true);
  });

  it('설비가 꺼진 채 욕실 안에서 방수를 만진 것은 설비를 만진 것이 아니다', () => {
    const i = setExtra(applyHousingType(fresh(), 'under10'), 'plumbing', 'waterproof', false);
    const old = applyHousingType(i, 'over20');
    expect(isOn(old, 'plumbing')).toBe(true);
    expect(st(old, 'plumbing').extras.waterproof).toBe(false);
  });

  it('새로고침해도 직접 만진 표시가 남는다', () => {
    const i = reload(applyHousingType(toggleGroup(fresh(), 'window'), 'under10'));
    expect(isOn(applyHousingType(i, 'over20'), 'window')).toBe(false);
  });

  it('표시가 없는 예전 저장분은 기본값과 다른 묶음을 직접 고친 것으로 본다', () => {
    const saved = fresh();
    st(saved, 'window').enabled = false;
    const i = applyHousingType(applyHousingType(reload(saved), 'under10'), 'over20');
    expect(isOn(i, 'window')).toBe(false);
  });

  it('같은 연식을 다시 눌러도 바뀌는 것이 없다', () => {
    const i = toggleGroup(toggleGroup(fresh(), 'film'), 'window');
    expect(onIds(applyHousingType(i, 'over20'))).toEqual(onIds(i));
  });

  it('평형을 고르기 전에 연식을 먼저 골라도 그 연식의 기본 구성으로 시작한다', () => {
    const i = applyArea(applyHousingType(createDefaultInput(), 'under10'), 34);
    for (const id of AGE) expect(isOn(i, id), id).toBe(false);
    expect(isOn(i, 'bathroom')).toBe(true);
  });
});
