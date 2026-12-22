// 저장된 견적(예전 구조 v4)이 새 구조(v5)에서도 열리는지 확인
import { describe, expect, it } from 'vitest';
// 예전 엔진으로 진짜 v4 입력을 만들어 쓴다(예전 코드는 관리자 화면용으로 남아 있다)
import { applyAreaChange, applyHousingTypeChange, createDefaultInput as oldDefault, enableDefaultProcesses } from '@/lib/calculator';
import { calculate, createDefaultInput, currentChoice, pricebook } from '../engine';
import { migrateV4, normalizeInput } from '../migrate';

function oldInput(area: number, grade: 'basic' | 'mid' | 'premium' = 'mid') {
  return enableDefaultProcesses(applyAreaChange(oldDefault(grade), area));
}
const st = (inp: ReturnType<typeof migrateV4>, id: string) => inp.groups.find(g => g.id === id)!;

describe('예전 저장 견적 → 새 구조', () => {
  it('평형·연식이 그대로 넘어오고(등급은 버린다) 금액이 계산된다', () => {
    const v5 = normalizeInput(JSON.parse(JSON.stringify(oldInput(34, 'premium'))))!;
    expect(v5.v).toBe(5);
    expect(v5.basic).toEqual({ area: 34, housingType: 'over20' });
    expect(v5.groups).toHaveLength(pricebook.groups.length);
    expect(calculate(v5).total).toBeGreaterThan(0);
  });
  it('예전에 켜져 있던 공정이 새 묶음으로 켜진다(전기+조명 → 전기·조명, 방문·몰딩 → 방문·목공 등)', () => {
    const v5 = migrateV4(oldInput(34));
    for (const id of ['demolition', 'window', 'plumbing', 'electrical', 'woodwork', 'middledoor', 'bathroom', 'tile', 'kitchen', 'storage', 'film', 'wallpaper', 'flooring', 'finish']) {
      expect(st(v5, id).enabled, id).toBe(true);
    }
    expect(st(v5, 'expansion').enabled).toBe(false);
    expect(st(v5, 'aircon').enabled).toBe(false);
  });
  it('예전 등급에서 잡혀 있던 자재는 가장 가까운 새 선택지로 옮겨진다(저장 당시 내용을 그대로 보여 준다)', () => {
    const lo = migrateV4(oldInput(34, 'basic'));
    const hi = migrateV4(oldInput(34, 'premium'));
    expect(st(lo, 'flooring').choice).toBe('vinyl');
    expect(st(hi, 'flooring').choice).toBe('wood');
    for (const v5 of [lo, hi]) {
      for (const g of pricebook.groups) {
        const c = st(v5, g.id).choice;
        if (c) expect(g.choice!.options.map(o => o.id), g.label).toContain(c);
      }
    }
    expect(calculate(hi).total).toBeGreaterThan(calculate(lo).total);
  });
  it('직접 고른 선택·수량·항목은 옮겨진다', () => {
    const old = oldInput(34);
    const P = (id: string) => old.processes.find(p => p.id === id)!;
    P('flooring').itemSelections['__process__'] = 'high';      // 강마루로 직접 바꿈
    P('film').itemSelections['__process__'] = 'high';          // 필름 전체
    P('door').count = 7;                                       // 방문 7조
    P('bathroom').count = 1;                                   // 욕실 1곳
    P('ceiling_work').enabled = true;                          // 천장 공사 켬
    P('kitchen').itemToggles['island'] = true;                 // 아일랜드 켬
    P('window').extraToggles = { 터닝도어: true };
    P('painting').enabled = false;                             // 탄성코트 끔
    const v5 = migrateV4(old);
    expect(st(v5, 'flooring').choice).toBe('wood');
    expect(st(v5, 'film').choice).toBe('window');
    expect(st(v5, 'woodwork').qty.doors).toBe(7);
    expect(st(v5, 'bathroom').qty.baths).toBe(1);
    expect(st(v5, 'woodwork').extras.ceiling).toBe(true);
    expect(st(v5, 'kitchen').extras.island).toBe(true);
    expect(st(v5, 'woodwork').extras.turning).toBe(true);   // 터닝도어는 방문·목공의 세부 항목이 됐다
    expect(st(v5, 'finish').extras.coating).toBe(false);
  });
  it('연식 10년 미만으로 저장한 견적: 꺼져 있던 철거·창호·설비가 꺼진 채로 넘어온다', () => {
    const v5 = migrateV4(applyHousingTypeChange(oldInput(34), 'under10'));
    expect(v5.basic.housingType).toBe('under10');
    expect(st(v5, 'demolition').enabled).toBe(false);
    expect(st(v5, 'window').enabled).toBe(false);
    expect(st(v5, 'plumbing').enabled).toBe(false);
    expect(st(v5, 'bathroom').enabled).toBe(true);
  });
  it('새 구조로 저장한 값은 그대로 열린다. 없어진 선택지·항목은 버린다', () => {
    const cur = createDefaultInput();
    cur.basic.area = 30;
    cur.groups[0] = { ...cur.groups[0], enabled: true, choice: '없는선택지', qty: { 없는수량: 3 }, extras: { 없는항목: true } };
    const v5 = normalizeInput(JSON.parse(JSON.stringify(cur)))!;
    expect(v5.groups[0].enabled).toBe(true);
    expect(v5.groups[0].choice).toBeUndefined();
    expect(v5.groups[0].qty).toEqual({});
    expect(v5.groups[0].extras).toEqual({});
    expect(currentChoice(pricebook.groups[0], v5.groups[0])).toBe(pricebook.groups[0].choice!.default);
  });
  it('예전 확장(방/거실/주방 중 하나 + 개소 수)은 곳별 항목으로 옮겨진다', () => {
    const old = oldInput(34);
    const ex = old.processes.find(p => p.id === 'expansion')!;
    ex.enabled = true;
    ex.itemSelections['__process__'] = 'room';
    ex.count = 2;
    const v5 = migrateV4(old);
    expect(st(v5, 'expansion').enabled).toBe(true);
    expect(st(v5, 'expansion').extras).toMatchObject({ living: false, room: true });
    expect(st(v5, 'expansion').qty.room).toBe(2);
  });
  it('등급이 들어 있는 2판 이전의 새 구조 저장분도 열린다(등급은 버린다)', () => {
    const cur = JSON.parse(JSON.stringify(createDefaultInput()));
    cur.basic = { area: 34, housingType: 'under10', grade: 'premium' };
    const v5 = normalizeInput(cur)!;
    expect(v5.basic).toEqual({ area: 34, housingType: 'under10' });
  });
  it('예전 에어컨(삼성 기본형·LG 기본형 + 대수)은 제품군과 대수로 옮겨진다(대수는 2~7대 안으로)', () => {
    const old = oldInput(34);
    const ac = old.processes.find(p => p.id === 'aircon')!;
    ac.enabled = true;
    ac.itemSelections['__process__'] = 'high';
    ac.count = 3;
    let v5 = migrateV4(old);
    expect(st(v5, 'aircon')).toMatchObject({ enabled: true, choice: 'lg_premium', qty: { units: 3 } });
    ac.itemSelections['__process__'] = 'mid';
    ac.count = 1;
    v5 = migrateV4(old);
    expect(st(v5, 'aircon')).toMatchObject({ choice: 'samsung_std', qty: { units: 2 } });
    expect(calculate(v5).processes.find(p => p.id === 'aircon')!.amount).toBe(355e4); // 34평 삼성 일반형 2대(3HP)
  });
  it('연식은 두 가지: 예전 "10~20년"·"20년 이상" 저장분은 "10년 이상"(over20)으로 열린다', () => {
    for (const h of ['ten20', 'over20', undefined, '이상한값']) {
      const cur = JSON.parse(JSON.stringify(createDefaultInput()));
      cur.basic = { area: 34, housingType: h };
      expect(normalizeInput(cur)!.basic.housingType, String(h)).toBe('over20');
    }
    const v4 = migrateV4(applyHousingTypeChange(oldInput(34), 'ten20'));
    expect(v4.basic.housingType).toBe('over20');
    expect(migrateV4(applyHousingTypeChange(oldInput(34), 'under10')).basic.housingType).toBe('under10');
  });
  it('알 수 없는 모양은 null', () => {
    expect(normalizeInput(null)).toBeNull();
    expect(normalizeInput('abc')).toBeNull();
    expect(normalizeInput({ foo: 1 })).toBeNull();
    expect(normalizeInput({ basic: { area: 30 }, processes: [{ id: 'x', enabled: true }] })).toBeNull(); // v3 이전
  });
});
