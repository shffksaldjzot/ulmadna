// 홈 계산기 공유 주소 왕복(만들기 → 읽기) — 받은 사람 금액이 보낸 사람과 같아야 한다(2026-12-26)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyArea, applyHousingType, calculate, createDefaultInput, pricebook, setChoice, setExtra, setQty, toggleGroup } from './calc-v2/engine';
import type { EstimateInput } from './calc-v2/types';
import { withShareUtm } from './share-utm';
import { decodeFromUrl, encodeToUrl } from './url-params';

beforeEach(() => vi.stubGlobal('window', { location: { origin: 'https://ulmadna.com' } }));
afterEach(() => vi.unstubAllGlobals());

const read = (q: string) => decodeFromUrl(new URLSearchParams(q));
const roundTrip = (input: EstimateInput) => decodeFromUrl(new URL(withShareUtm(encodeToUrl(input), 'kakao', 'home')).searchParams);
const onIds = (i: EstimateInput | null) => i!.groups.filter((g) => g.enabled).map((g) => g.id);
const start = (area = 34) => applyArea(createDefaultInput(), area);
/** 직접 만졌다는 표시(touched)는 보낸 사람 화면에서만 쓰는 값이라 주소에 담지 않는다 */
const plain = (i: EstimateInput): EstimateInput => ({ ...i, groups: i.groups.map((g) => { const c = { ...g }; delete c.touched; return c; }) });
const same = (input: EstimateInput) => {
  const got = roundTrip(input)!;
  expect(got).toEqual(plain(input));
  expect(calculate(got)).toEqual(calculate(input));
};

describe('공유 주소 왕복', () => {
  it('평형·연식·끈 공정', () => {
    let i = applyHousingType(start(27), 'under10');
    for (const id of ['kitchen', 'film']) i = toggleGroup(i, id);
    same(i);
  });

  it('전부 켠 상태(off 가 빈 값)', () => {
    const i = start();
    same({ ...i, groups: i.groups.map((g) => ({ ...g, enabled: true })) });
  });

  it('모든 선택지·수량·세부 항목을 하나씩 바꿔도 같다(꺼 둔 묶음의 선택 포함)', () => {
    for (const g of pricebook.groups) {
      for (const o of g.choice?.options ?? []) same(setChoice(start(), g.id, o.id));
      for (const q of [...g.qty, ...g.extras.flatMap((x) => (x.qty ? [{ ...x.qty, id: x.id }] : []))]) {
        same(setQty(start(), g.id, q.id, q.min));
        same(setQty(start(), g.id, q.id, q.max));
      }
      for (const x of g.extras) same(setExtra(toggleGroup(start(), g.id), g.id, x.id, !x.defaultOn));
    }
  });

  it('범위를 넘긴 채 저장돼 있던 수량도 금액은 같다', () => {
    const i = setQty(start(), 'bathroom', 'baths', 99);
    expect(calculate(roundTrip(i)!).total).toBe(calculate(i).total);
  });
});

describe('이미 퍼진 주소', () => {
  it('세부 선택(s)이 없던 주소', () => {
    const got = read('a=34&h=over20&off=expansion,aircon');
    expect(onIds(got)).toEqual(pricebook.groups.map((g) => g.id).filter((id) => id !== 'expansion' && id !== 'aircon'));
  });

  it('등급이 있던 옛 주소: 합쳐진 공정은 하나라도 켜져 있으면 켠다', () => {
    const off = onIds(read('a=34&h=ten20&g=mid&off=molding,lighting,aircon'));
    expect(off).toContain('woodwork');
    expect(off).toContain('electrical');
    expect(off).not.toContain('aircon');
    const on = read('a=24&h=under10&g=premium&on=furniture,entrance_door');
    expect(onIds(on).sort()).toEqual(['middledoor', 'storage']);
    expect(on!.basic).toEqual({ area: 24, housingType: 'under10' });
  });

  it('평형만 있는 주소(블로그 예산 칸)는 공유 주소로 보지 않는다', () => {
    expect(read('a=34')).toBeNull();
    expect(read('')).toBeNull();
  });
});

describe('이상한 값', () => {
  it('평형이 범위 밖이거나 숫자가 아니면 null(평소 화면)', () => {
    for (const a of ['9', '81', '-5', '34.5', 'abc', '', '1e999']) expect(read(`a=${a}&h=over20&on=kitchen`)).toBeNull();
  });

  it('없는 공정·연식·목록이면 그 평형의 기본 상태', () => {
    expect(read('a=34&h=zzz&on=foo,bar')).toEqual(start());
    expect(read('a=34&h=over20&off=foo')).toEqual(start());
    expect(read('a=34&h=over20&on=')).toEqual(start());
    expect(onIds(read('a=34&h=over20&on=kitchen,foo'))).toEqual(['kitchen']);
  });

  it('세부 선택의 없는 이름·범위 밖 숫자는 그 토막만 버린다', () => {
    const i = read('a=34&h=over20&on=bathroom&s=bathroom.q.baths.99-bathroom.q.baths.-bathroom.c.gold-foo.c.x-bathroom.x.nope.1-bathroom.x.constructor.1-__proto__.x.a.1---bathroom.c.import')!;
    expect(i.groups.find((g) => g.id === 'bathroom')).toEqual({ id: 'bathroom', enabled: true, choice: 'import', qty: {}, extras: {} });
  });
});
