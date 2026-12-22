// 홈 견적 계산기 v2 엔진 테스트
//  - 단가표 숫자 자체는 생성기가 다시 만들 때마다 바뀔 수 있으므로, 숫자를 박아 두지 않고 "규칙"을 확인한다.
//  - 2판(2026-12-22): 묶음 금액 = 뼈대 금액 + 세부 항목(전부 켜고 끌 수 있다). 등급 단추 없음.
import { describe, expect, it } from 'vitest';
import {
  applyArea, applyHousingType, autoQty, calcGroup, calculate, createDefaultInput, currentChoice, currentQty,
  evalAmount, extraAmount, groupLine, pricebook, ridersOf, setChoice, setExtra, setQty, tableQty, tableRow, tableUnits, toggleGroup, validation,
} from '../engine';
import type { EstimateInput, GroupState } from '../types';

/** 평형을 고른 직후의 기본 상태 */
function fresh(area: number): EstimateInput {
  return applyArea(createDefaultInput(), area);
}
const G = (id: string) => pricebook.groups.find(g => g.id === id)!;
const blank = (id: string, over: Partial<GroupState> = {}): GroupState => ({ id, enabled: true, qty: {}, extras: {}, ...over });
const amountOf = (inp: EstimateInput, id: string) => calculate(inp).processes.find(p => p.id === id)?.amount ?? 0;
const AREAS = [18, 24, 34, 45, 59];

describe('단가표 모양', () => {
  it('묶음은 16개이고 id가 겹치지 않는다', () => {
    expect(pricebook.groups).toHaveLength(16);
    expect(new Set(pricebook.groups.map(g => g.id)).size).toBe(16);
  });
  it('묶음마다 주요 선택은 최대 한 가지, 선택지는 2~3개(업체 단가표 묶음은 4개까지)이고 34평 기본 상태에서 싼 것부터 놓인다', () => {
    for (const g of pricebook.groups) {
      if (!g.choice) continue;
      expect(g.choice.options.length).toBeGreaterThanOrEqual(2);
      expect(g.choice.options.length).toBeLessThanOrEqual(g.table ? 4 : 3);
      expect(g.choice.options.some(o => o.id === g.choice!.default), `${g.label} 기본 선택지`).toBe(true);
      const amounts = g.choice.options.map(o => calcGroup(g, blank(g.id, { choice: o.id }), 34).amount);
      for (let i = 1; i < amounts.length; i++) expect(amounts[i], `${g.label} 선택지 순서`).toBeGreaterThanOrEqual(amounts[i - 1]);
    }
  });
  it('모든 값에 출처가 붙어 있다', () => {
    for (const g of pricebook.groups) {
      if (g.total) expect(g.totalSource, `${g.label} 기본 상태 금액`).toBeTruthy();
      for (const o of g.choice?.options ?? []) expect(o.source, `${g.label} ${o.label}`).toBeTruthy();
      for (const q of g.qty) expect(q.source, `${g.label} ${q.label}`).toBeTruthy();
      for (const x of g.extras) expect(x.source, `${g.label} ${x.label}`).toBeTruthy();
    }
  });
  it('이름에 평가 낱말(고급·일반형·보급형 등)을 쓰지 않는다 — 실제 자재·제품 종류로 적는다', () => {
    const banned = /고급|프리미엄|일반형|보급|중급|가성비|대중적|하이엔드|럭셔리/;
    for (const g of pricebook.groups) {
      expect(g.label).not.toMatch(banned);
      if (g.choice) expect(g.choice.label).not.toMatch(banned);
      // 예외: 업체 단가표 묶음(시스템 에어컨)의 제품군 이름은 단가표에 적힌 제품군 이름 그대로 쓴다(운영자 지시 2026-12-22 — "LG 프리미엄"·"삼성 일반형")
      for (const o of g.choice?.options ?? []) if (!g.table) expect(`${o.label} ${o.hint ?? ''}`, `${g.label} 선택지`).not.toMatch(banned);
      for (const x of g.extras) expect(`${x.label} ${x.hint ?? ''}`, `${g.label} 항목`).not.toMatch(banned);
    }
  });
  it('운영자가 되살리라고 한 세부 항목이 전부 있다', () => {
    const want: Record<string, string[]> = {
      electrical: ['switch', 'downlight', 'induction', 'indirect', 'detector', 'intercom', 'rewire', 'panel'],
      woodwork: ['doors', 'molding', 'artwall', 'insulation', 'aircon_ceiling', 'turning'],
      wallpaper: ['putty'],
      bathroom: ['tub', 'grout'],
      plumbing: ['waterproof', 'zendai', 'gas', 'distributor', 'heating'],
      window: ['screen'],
      kitchen: ['appliance'],
      expansion: ['living', 'room', 'kitchen'],
    };
    for (const [gid, ids] of Object.entries(want)) {
      const have = G(gid).extras.map(x => x.id);
      for (const id of ids) expect(have, `${gid}.${id}`).toContain(id);
    }
  });
  it('기본 켜짐 = 따로 적힌 비율이 기준(40%) 이상인 항목. 예외(방식을 조정한 곳)는 단가표에 적혀 있다', () => {
    const rule = pricebook.meta.rules.defaultOnRate;
    for (const g of pricebook.groups) {
      if (g.id === 'expansion' || g.id === 'plumbing') continue; // 항목 합이 합계 중앙값에 가깝게 맞춘 묶음(meta.notes 와 분류표에 적음)
      for (const x of g.extras) {
        if (x.source?.kind === 'fit' || x.id === 'cleaning') continue; // 공정 합계에 맞춘 항목·운영자가 기본 켜짐으로 정한 항목
        const adjusted = pricebook.meta.notes.some(n => n.includes(`"${x.label}"`));
        if (!adjusted) expect(x.defaultOn, `${g.label} ${x.label} (${x.rate}%)`).toBe(x.rate >= rule);
      }
    }
  });
});

describe('기본 상태', () => {
  it('평형을 고르기 전에는 0원', () => {
    expect(calculate(createDefaultInput()).total).toBe(0);
  });
  it('평형을 고르면 연식 20년 이상 기준 묶음이 켜진다(확장·에어컨은 꺼짐)', () => {
    const inp = fresh(34);
    const on = inp.groups.filter(g => g.enabled).map(g => g.id);
    expect(on).not.toContain('expansion');
    expect(on).not.toContain('aircon');
    expect(on).toContain('window');
    expect(on).toHaveLength(14);
  });
  it('예상 금액 = 공사비 + 공과잡비·이윤 등, 부가세 포함액 = 예상 금액 + 부가세(화면의 합이 맞아야 한다)', () => {
    for (const area of AREAS) {
      const r = calculate(fresh(area));
      expect(r.subtotal).toBe(r.processes.reduce((s, p) => s + p.amount, 0));
      expect(r.overhead).toBe(Math.round(r.subtotal * pricebook.meta.overheadRate));
      expect(r.total).toBe(r.subtotal + r.overhead);
      expect(r.totalWithVat).toBe(r.total + r.vat);
      expect(r.vat).toBe(Math.round(r.total * 0.1));
    }
  });
  it('연식 할인은 없다 — 연식은 켜지는 묶음만 바꾼다', () => {
    const a = calculate(fresh(34));
    const b = calculate(applyHousingType(fresh(34), 'under10'));
    expect(b.total).toBeLessThan(a.total);
    const off = pricebook.groups.filter(g => g.defaultOn.over20 && !g.defaultOn.under10).map(g => g.id);
    expect(off.length).toBeGreaterThan(0);
    // 두 연식에서 모두 켜지는 묶음은 금액이 같다(붙어 온 항목이 얹히는 묶음은 뺀다)
    const hosts = new Set(pricebook.groups.flatMap(g => g.extras.map(x => x.ridesWith).filter(Boolean) as string[]));
    for (const p of b.processes) {
      if (hosts.has(p.id)) continue;
      expect(p.amount, p.name).toBe(a.processes.find(x => x.id === p.id)!.amount);
    }
  });
  it('평형이 커지면 합계도 커진다', () => {
    let prev = 0;
    for (let area = 15; area <= 60; area += 3) {
      const t = calculate(fresh(area)).total;
      expect(t, `${area}평`).toBeGreaterThan(prev);
      prev = t;
    }
  });
});

describe('뼈대 금액 + 세부 항목', () => {
  it('기본 상태 금액이 있는 묶음: 아무것도 안 바꾼 금액 = 공정 중앙값(기본 상태 금액) 그대로', () => {
    for (const g of pricebook.groups.filter(x => x.total)) {
      for (const area of AREAS) {
        const want = evalAmount(g.total, area) + g.qty.filter(q => !q.inBase).reduce((s, q) => s + autoQty(q, area) * q.unitPrice, 0);
        expect(Math.abs(calcGroup(g, blank(g.id), area).amount - Math.max(0, want)), `${g.label} ${area}평`).toBeLessThanOrEqual(1);
      }
    }
  });
  it('뼈대 금액은 음수가 아니고, 대표 평형에서 공정 중앙값의 일정 비율 이상 남는다', () => {
    for (const g of pricebook.groups.filter(x => x.total && x.extras.some(e => e.defaultOn))) {
      for (const area of [24, 34, 45]) {
        const total = evalAmount(g.total, area);
        const on = g.extras.filter(x => x.defaultOn).reduce((s, x) => s + extraAmount(x, area, g.choice?.default ?? null), 0);
        expect((total - on) / total, `${g.label} ${area}평 뼈대 비율`).toBeGreaterThanOrEqual(pricebook.meta.rules.minSkeleton);
      }
    }
  });
  it('기본 켜짐 항목을 끄면 그 줄 금액만큼 빠지고, 기본 꺼짐 항목을 켜면 그만큼 더해진다 — 모든 묶음·모든 항목', () => {
    for (const g of pricebook.groups) {
      for (const area of [24, 34, 45]) {
        const base = calcGroup(g, blank(g.id), area).amount;
        for (const x of g.extras) {
          const perQ = x.perQty ? g.qty.find(q => q.id === x.perQty) : undefined; // 실내기 대수만큼 곱하는 항목(에어컨 UV)
          const amt = extraAmount(x, area, g.choice?.default ?? null, perQ ? autoQty(perQ, area) : undefined);
          const flipped = calcGroup(g, blank(g.id, { extras: { [x.id]: !x.defaultOn } }), area).amount;
          expect(Math.abs(flipped - (base + (x.defaultOn ? -amt : amt))), `${g.label} ${x.label} ${area}평`).toBeLessThanOrEqual(2);
          expect(amt, `${g.label} ${x.label} 금액`).toBeGreaterThan(0);
        }
      }
    }
  });
  it('세부 항목을 전부 꺼도 금액이 음수가 되지 않는다', () => {
    for (const g of pricebook.groups) {
      const allOff = Object.fromEntries(g.extras.map(x => [x.id, false]));
      expect(calcGroup(g, blank(g.id, { extras: allOff }), 34).amount, g.label).toBeGreaterThanOrEqual(0);
    }
  });
  it('항목 합 묶음(기본 상태 금액 없음): 켠 항목의 합이 묶음 금액', () => {
    for (const id of ['tile', 'storage', 'finish', 'plumbing', 'expansion']) {
      const g = G(id);
      expect(g.total, id).toBeNull();
      const want = g.extras.filter(x => x.defaultOn).reduce((s, x) => s + extraAmount(x, 34, null), 0);
      expect(Math.abs(calcGroup(g, blank(id), 34).amount - want), id).toBeLessThanOrEqual(2);
    }
  });
  it('내역(fieldBreakdown)의 합 = 묶음 금액', () => {
    for (const g of pricebook.groups) {
      const r = calcGroup(g, blank(g.id), 34);
      expect(Math.abs(r.fieldBreakdown.reduce((s, b) => s + b.amount, 0) - r.amount), g.label).toBeLessThanOrEqual(g.extras.length + 2);
    }
  });
});

describe('주요 선택·수량', () => {
  it('선택지를 바꾸면 그 묶음 금액만 바뀐다', () => {
    const inp = fresh(34);
    const before = calculate(inp);
    const g = G('flooring');
    const other = g.choice!.options.find(o => o.id !== currentChoice(g, inp.groups.find(s => s.id === 'flooring')))!;
    const after = calculate(setChoice(inp, 'flooring', other.id));
    for (const p of after.processes) {
      const b = before.processes.find(x => x.id === p.id)!.amount;
      if (p.id === 'flooring') expect(p.amount).not.toBe(b);
      else expect(p.amount, p.name).toBe(b);
    }
  });
  it('방문: 문틀까지 교체가 방문만 교체보다 비싸고, 차이는 문 수 × 한 개당 차이', () => {
    const g = G('woodwork');
    const doors = g.extras.find(x => x.id === 'doors')!;
    const n = autoQty(doors.qty!, 34);
    const leaf = calcGroup(g, blank('woodwork', { choice: 'leaf' }), 34).amount;
    const frame = calcGroup(g, blank('woodwork', { choice: 'frame' }), 34).amount;
    const diff = evalAmount(doors.amountByChoice!.frame, 34) - evalAmount(doors.amountByChoice!.leaf, 34);
    expect(diff).toBeGreaterThan(0);
    expect(frame - leaf).toBe(n * diff);
  });
  it('세부 항목 수량(방문 수·매립등 개수)은 평형에서 자동으로 잡히고, 고치면 한 개당 값만큼 움직인다', () => {
    for (const [gid, xid] of [['woodwork', 'doors'], ['electrical', 'downlight']] as const) {
      const g = G(gid);
      const x = g.extras.find(e => e.id === xid)!;
      const auto = autoQty(x.qty!, 34);
      expect(currentQty(xid, x.qty!, blank(gid), 34)).toBe(auto);
      const unit = evalAmount(x.amountByChoice?.[g.choice?.default ?? ''] ?? x.amount, 34);
      const base = calcGroup(g, blank(gid), 34).amount;
      const more = calcGroup(g, blank(gid, { qty: { [xid]: auto + x.qty!.step } }), 34).amount;
      expect(more - base, `${gid}.${xid}`).toBe(unit * x.qty!.step);
    }
  });
  it('욕실 수: 1~3곳, 한 곳 늘리고 줄일 때마다 같은 금액만큼 움직인다', () => {
    const g = G('bathroom');
    const q = g.qty.find(x => x.id === 'baths')!;
    expect([q.min, q.max]).toEqual([1, 3]);
    const at = (n: number) => calcGroup(g, blank('bathroom', { qty: { baths: n } }), 34).amount;
    expect(at(3) - at(2)).toBe(q.unitPrice);
    expect(at(2) - at(1)).toBe(q.unitPrice);
    expect(at(autoQty(q, 34))).toBe(calcGroup(g, blank('bathroom'), 34).amount);
  });
  it('바닥 타일: 실제 견적 항목 단가(건수 적음 표시)', () => {
    const o = G('flooring').choice!.options.find(x => x.id === 'tile')!;
    expect(o.source!.kind).toBe('real');
    expect(o.source!.thin).toBe(true);
    expect(o.amount!.perPyeong).toBe(140000);
  });
  it('시스템 에어컨: 업체 단가표 한 칸(제품군 × 실내기 대수 × 평형)', () => {
    const g = G('aircon');
    const t = g.table!;
    expect(t).toBeTruthy();
    expect(g.choice!.default).toBe('samsung_std');
    const at = (area: number, choice: string, units: number) => calcGroup(g, blank('aircon', { choice, qty: { units } }), area).amount;
    // 자료 A·B의 칸 그대로(만원, 부가세 별도)
    expect(at(34, 'samsung_std', 4)).toBe(585e4);        // 5HP(30~40평) 4대
    expect(at(34, 'lg_premium', 4)).toBe(650e4);
    expect(at(34, 'samsung_infinity', 4)).toBe(670e4);
    expect(at(34, 'samsung_mupung', 4)).toBe(540e4);
    expect(at(24, 'samsung_std', 2)).toBe(340e4);        // 2.5HP(20평대) 2대
    expect(at(24, 'samsung_std', 4)).toBe(535e4);        // 4HP(25평형) 4대
    expect(at(45, 'lg_premium', 6)).toBe(895e4);         // 6HP(40평대) 6대
    expect(at(45, 'samsung_infinity', 5)).toBe(805e4);   // 6HP(40평대) 5대
    expect(at(18, 'samsung_mupung', 7)).toBe(880e4);
    // 평형별 기본 대수
    const q = g.qty.find(x => x.id === t.qtyId)!;
    expect([18, 22, 24, 34, 39, 40, 45].map(a => autoQty(q, a))).toEqual([2, 3, 4, 4, 4, 5, 5]);
    // 기본 상태 = 기본 제품군 + 평형별 기본 대수
    expect(calcGroup(g, blank('aircon'), 34).amount).toBe(585e4);
  });
  it('시스템 에어컨: 표에 없는 대수는 고를 수 없다(7대는 삼성 무풍만). 예전 저장분의 표 밖 대수는 표 안으로', () => {
    const g = G('aircon');
    const t = g.table!;
    expect(tableUnits(t, 'samsung_mupung')).toEqual([2, 3, 4, 5, 6, 7]);
    for (const c of ['samsung_std', 'lg_premium', 'samsung_infinity']) expect(tableUnits(t, c)).toEqual([2, 3, 4, 5, 6]);
    // 모든 평형·제품군·대수에서 표 한 칸이 있다
    for (const area of AREAS) for (const o of g.choice!.options) for (const u of tableUnits(t, o.id)) expect(tableRow(t, o.id, u, area), `${area}평 ${o.label} ${u}대`).toBeTruthy();
    expect(tableQty(g, blank('aircon', { choice: 'lg_premium', qty: { units: 7 } }), 34)).toBe(6);
    expect(tableQty(g, blank('aircon', { qty: { units: 1 } }), 34)).toBe(2);
  });
  it('시스템 에어컨 세부 항목: 기본 꺼짐, UV는 실내기 대수만큼', () => {
    const g = G('aircon');
    expect(g.extras.map(x => x.id)).toEqual(['angle', 'double', 'uv', 'purify']);
    expect(g.extras.every(x => !x.defaultOn)).toBe(true);
    const base = calcGroup(g, blank('aircon', { qty: { units: 5 } }), 34).amount;
    const withUv = calcGroup(g, blank('aircon', { qty: { units: 5 }, extras: { uv: true } }), 34).amount;
    expect(withUv - base).toBe(5 * 10e4);
    const all = calcGroup(g, blank('aircon', { qty: { units: 5 }, extras: { angle: true, double: true, uv: true, purify: true } }), 34);
    expect(all.amount - base).toBe(15e4 + 10e4 + 50e4 + 30e4);
    expect(all.fieldBreakdown.map(b => b.label)).toContain('UV 기능 5대');
  });
  it('발코니 확장: 거실·방·주방을 따로 켜고 끄고, 방은 곳 수만큼 곱한다', () => {
    const g = G('expansion');
    const x = (id: string) => g.extras.find(e => e.id === id)!;
    expect(x('room').qty).toBeTruthy();
    const only = (extras: Record<string, boolean>, qty: Record<string, number> = {}) =>
      calcGroup(g, blank('expansion', { extras: { living: false, room: false, kitchen: false, ...extras }, qty }), 34).amount;
    expect(only({ living: true })).toBe(evalAmount(x('living').amount, 34));
    expect(only({ kitchen: true })).toBe(evalAmount(x('kitchen').amount, 34));
    expect(only({ room: true }, { room: 3 })).toBe(3 * evalAmount(x('room').amount, 34));
    expect(only({ living: true, room: true, kitchen: true }, { room: 2 }))
      .toBe(evalAmount(x('living').amount, 34) + 2 * evalAmount(x('room').amount, 34) + evalAmount(x('kitchen').amount, 34));
  });
  it('철거: 집 전체에 바닥 마감재 철거가 들어 있고(따로 켜는 마루 철거 항목 없음), 난방 배관 교체는 배관·설비에 기본 꺼짐으로 있다', () => {
    expect(G('demolition').extras).toHaveLength(0);
    expect(G('flooring').extras).toHaveLength(0);
    const heat = G('plumbing').extras.find(x => x.id === 'heating')!;
    expect(heat.defaultOn).toBe(false);
    expect(heat.amount.perPyeong).toBeGreaterThan(0);
    expect(heat.hint).toBeTruthy();
  });
});

describe('욕실 방수(배관·설비에 모음)', () => {
  const wp = G('plumbing').extras.find(x => x.id === 'waterproof')!;
  it('배관·설비 묶음의 항목이고 욕실에 붙어 다닌다', () => {
    expect(wp.ridesWith).toBe('bathroom');
    expect(ridersOf('bathroom').map(r => r.extra.id)).toContain('waterproof');
  });
  it('설비와 욕실이 모두 켜져 있으면 설비 쪽에 한 번만 들어간다', () => {
    const inp = fresh(34);
    const withWp = amountOf(inp, 'plumbing');
    const without = amountOf(setExtra(inp, 'plumbing', 'waterproof', false), 'plumbing');
    expect(withWp - without).toBe(evalAmount(wp.amount, 34));
    expect(amountOf(inp, 'bathroom')).toBe(calcGroup(G('bathroom'), blank('bathroom'), 34).amount);
  });
  it('설비를 꺼도 욕실 방수는 빠지지 않는다 — 욕실 금액에 얹힌다', () => {
    const inp = fresh(34);
    const off = toggleGroup(inp, 'plumbing');
    expect(amountOf(off, 'plumbing')).toBe(0);
    expect(amountOf(off, 'bathroom') - amountOf(inp, 'bathroom')).toBe(evalAmount(wp.amount, 34));
    // 그 상태에서 방수를 끄면 욕실에서도 빠진다
    expect(amountOf(setExtra(off, 'plumbing', 'waterproof', false), 'bathroom')).toBe(amountOf(inp, 'bathroom'));
  });
  it('욕실을 끄면 설비 쪽 방수도 계산하지 않는다', () => {
    const inp = fresh(34);
    const off = toggleGroup(inp, 'bathroom');
    expect(amountOf(inp, 'plumbing') - amountOf(off, 'plumbing')).toBe(evalAmount(wp.amount, 34));
  });
  it('선택지 단추에 적는 금액(groupLine)은 머리줄 금액과 같다', () => {
    const off = toggleGroup(fresh(34), 'plumbing');
    expect(groupLine(G('bathroom'), off).amount).toBe(amountOf(off, 'bathroom'));
  });
});

describe('상태 바꾸기', () => {
  it('묶음을 끄면 합계에서 빠진다', () => {
    const inp = fresh(34);
    const a = calculate(inp);
    const b = calculate(toggleGroup(inp, 'window'));
    expect(a.subtotal - b.subtotal).toBe(a.processes.find(p => p.id === 'window')!.amount);
  });
  it('평형을 바꿔도 직접 고친 선택·수량·항목은 남는다', () => {
    let inp = fresh(34);
    inp = setChoice(inp, 'flooring', 'vinyl');
    inp = setQty(inp, 'woodwork', 'doors', 7);
    inp = setExtra(inp, 'electrical', 'indirect', true);
    const next = applyArea(inp, 45);
    expect(next.groups.find(g => g.id === 'flooring')!.choice).toBe('vinyl');
    expect(next.groups.find(g => g.id === 'woodwork')!.qty.doors).toBe(7);
    expect(next.groups.find(g => g.id === 'electrical')!.extras.indirect).toBe(true);
  });
  it('범위 띠는 집 전체 공사 상태(철거·욕실·주방·도배·바닥이 모두 켜짐)에서만 나온다', () => {
    const inp = fresh(34);
    const r = calculate(inp);
    expect(r.fullRemodel).toBe(true);
    expect(r.range!.low).toBe(Math.round(r.total * validation.range.p25));
    expect(r.range!.high).toBe(Math.round(r.total * validation.range.p75));
    expect(calculate(toggleGroup(inp, 'kitchen')).range).toBeNull();
  });
});
