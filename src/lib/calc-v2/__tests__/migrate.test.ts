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
  it('평형·연식·등급이 그대로 넘어오고 금액이 계산된다', () => {
    const v5 = normalizeInput(JSON.parse(JSON.stringify(oldInput(34, 'premium'))))!;
    expect(v5.v).toBe(5);
    expect(v5.basic).toEqual({ area: 34, housingType: 'over20', grade: 'premium' });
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
  it('기본값 그대로였던 선택은 옮기지 않는다(새 등급 규칙을 따름)', () => {
    const v5 = migrateV4(oldInput(34));
    expect(st(v5, 'flooring').choice).toBeUndefined();
    expect(st(v5, 'woodwork').qty.doors).toBeUndefined();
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
    expect(st(v5, 'window').extras.turning).toBe(true);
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
    const cur = createDefaultInput('mid');
    cur.basic.area = 30;
    cur.groups[0] = { ...cur.groups[0], enabled: true, choice: '없는선택지', qty: { 없는수량: 3 }, extras: { 없는항목: true } };
    const v5 = normalizeInput(JSON.parse(JSON.stringify(cur)))!;
    expect(v5.groups[0].enabled).toBe(true);
    expect(v5.groups[0].choice).toBeUndefined();
    expect(v5.groups[0].qty).toEqual({});
    expect(v5.groups[0].extras).toEqual({});
    expect(currentChoice(pricebook.groups[0], v5.groups[0], 'mid')).toBe(pricebook.groups[0].choice!.default);
  });
  it('알 수 없는 모양은 null', () => {
    expect(normalizeInput(null)).toBeNull();
    expect(normalizeInput('abc')).toBeNull();
    expect(normalizeInput({ foo: 1 })).toBeNull();
    expect(normalizeInput({ basic: { area: 30 }, processes: [{ id: 'x', enabled: true }] })).toBeNull(); // v3 이전
  });
});
