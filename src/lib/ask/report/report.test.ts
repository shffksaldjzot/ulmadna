// 내 견적서 비교 리포트 계산 시험(2026-12-22)
//  1) 시세 생성기(파이썬)와 같은 규칙으로 품목 금액·같이 적힌 항목을 뽑는지 — 이미 판독된 물어보기 견적 16부로 견줌
//  2) 범위 위/안/아래 판정
//  3) 표본 30건 미만 칸은 견주지 않음
//  4) 견적서 줄 글자(업체명·이름·전화·단지명)가 리포트 결과에 나오지 않음
import { describe, expect, it } from 'vitest';
import fixtures from './__fixtures__/ask-inputs.json';
import rates from '@/data/sise/report-rates.json';
import { sise, type SiseBook } from '@/lib/sise/data';
import { buildReport, MIN_SAMPLE, type ReportRates } from './build';
import { EXTRA_LINES, ITEM_RULES, itemAmount, hasExtra, toEst, type ReportInput } from './rules';
import { inputFromBasis } from './index';

type Fx = {
  id: string;
  input: ReportInput;
  expect: { full: boolean; base: number | null; amounts: Record<string, number | null>; includes: Record<string, Record<string, boolean>>; extra: Record<string, boolean> };
};
const FX = fixtures as unknown as Fx[];
const RATES = rates as ReportRates;

describe('시세 생성기와 같은 규칙', () => {
  it('시험 자료가 있다(물어보기 견적 10부 이상)', () => {
    expect(FX.length).toBeGreaterThanOrEqual(10);
  });

  for (const fx of FX) {
    it(`${fx.id}: 집 전체 판정·합계·품목 금액·같이 적힌 항목이 같다`, () => {
      const e = toEst(fx.input);
      expect(e.full).toBe(fx.expect.full);
      expect(e.base === null ? null : Math.round(e.base)).toBe(fx.expect.base);
      const got: Record<string, number | null> = {};
      for (const r of ITEM_RULES) {
        const a = itemAmount(e, r);
        if (a !== undefined) got[r.id] = a === null ? null : Math.round(a);
      }
      expect(got).toEqual(fx.expect.amounts);
      for (const r of ITEM_RULES) {
        const inc = Object.fromEntries(r.includes.map(([l, f]) => [l, f(e)]));
        expect(inc, r.id).toEqual(fx.expect.includes[r.id]);
      }
      expect(Object.fromEntries(EXTRA_LINES.map(x => [x.key, hasExtra(e, x.re)]))).toEqual(fx.expect.extra);
    });
  }
});

/** 30평대 집 전체 견적(부가세 별도, 턴키) 하나를 줄 금액으로 만든다 */
function make30(lines: [string, string, number][], extra: Partial<ReportInput> = {}): ReportInput {
  const sum = lines.reduce((s, l) => s + l[2], 0);
  return { pyeong: 34, scope: 'full', estimateType: 'turnkey', vatMode: 'excluded', subtotal: sum, total: null, lines: lines.map(([p, n, a]) => ({ p, n, a })), ...extra };
}

describe('범위 위/안/아래', () => {
  const page = (slug: string) => sise.pages.find(p => p.slug === slug)!;
  it('욕실이 30평대 절반 범위보다 높으면 above, 도배가 범위 안이면 in, 철거가 낮으면 below', () => {
    const bath = page('bathroom-30py');
    const wall = page('wallpaper-30py');
    const demo = page('demolition-30py');
    const r = buildReport(
      make30([
        ['bathroom', '욕실 리모델링', (bath.p75 + 200) * 1e4],
        ['wallpaper', '도배 실크', wall.median * 1e4],
        ['demolition', '철거', Math.max(10, demo.p25 - 100) * 1e4],
        ['furniture', '싱크대', 600e4],
        ['flooring', '강마루', 400e4],
        ['electrical', '전기', 300e4],
        ['woodwork', '목공', 500e4],
        ['window', '샷시 전체', 1500e4],
      ]),
      sise, RATES,
    );
    const z = Object.fromEntries(r.rows.map(x => [x.item, x.zone]));
    expect(z.bathroom).toBe('above');
    expect(z.wallpaper).toBe('in');
    expect(z.demolition).toBe('below');
    expect(r.total).not.toBeNull();
    expect(r.total!.topPercent).toBeGreaterThanOrEqual(1);
    expect(r.total!.topPercent).toBeLessThanOrEqual(100);
    // 물어볼 것: 범위 밖 공정이 먼저, 최대 3개
    expect(r.asks.length).toBeLessThanOrEqual(3);
    expect(r.asks.slice(0, 2).map(a => a.label).sort()).toEqual(['욕실', '철거'].sort());
  });

  it('철거 줄에 폐기물이 없으면 "따로 안 적힌 항목"에 폐기물 처리가 비율과 함께 나온다', () => {
    const r = buildReport(make30([['demolition', '철거', 300e4], ['bathroom', '욕실', 900e4], ['wallpaper', '도배', 350e4], ['flooring', '바닥', 400e4], ['electrical', '전기', 300e4], ['furniture', '주방', 600e4], ['woodwork', '목공', 400e4]]), sise, RATES);
    const waste = r.missing.find(m => m.key === 'waste');
    expect(waste).toBeDefined();
    expect(waste!.rate).toBeGreaterThanOrEqual(30);
    // 같은 뜻(철거의 "폐기물 처리 따로 적힘"과 집 전체의 "폐기물 처리")은 한 번만
    expect(r.missing.filter(m => m.label.startsWith('폐기물')).length).toBe(1);
  });

  it('평형을 모르면 총액·평형대 칸 없이 "평형 필요"', () => {
    const r = buildReport(make30([['bathroom', '욕실', 900e4]], { pyeong: null }), sise, RATES);
    expect(r.needs).toContain('pyeong');
    expect(r.total).toBeNull();
    expect(r.rows.find(x => x.item === 'bathroom')).toBeUndefined();
  });

  it('부분 공사를 고르면 총액은 견주지 않는다', () => {
    const r = buildReport(make30([['bathroom', '욕실', 900e4]], { scopeChoice: 'partial' }), sise, RATES);
    expect(r.total).toBeNull();
    expect(r.rows.map(x => x.item)).toEqual(['bathroom']);
  });
});

describe('표본 30건 미만 칸은 견주지 않는다', () => {
  it('시세 칸 건수가 29건이면 그 공정은 skipped(thin)', () => {
    const thin: SiseBook = { ...sise, pages: sise.pages.map(p => (p.slug === 'bathroom-30py' ? { ...p, n: MIN_SAMPLE - 1 } : p)) };
    const r = buildReport(make30([['bathroom', '욕실', 900e4]]), thin, RATES);
    expect(r.rows.find(x => x.item === 'bathroom')).toBeUndefined();
    expect(r.skipped).toContainEqual({ label: '욕실', why: 'thin' });
  });

  it('집 전체 줄 비율도 평형대 표본이 30건 미만이면 쓰지 않는다', () => {
    const thinRates: ReportRates = { ...RATES, bands: { '30': { ...RATES.bands['30'], n: MIN_SAMPLE - 1 } } };
    const r = buildReport(make30([['demolition', '철거', 300e4], ['bathroom', '욕실', 900e4], ['wallpaper', '도배', 350e4], ['flooring', '바닥', 400e4], ['electrical', '전기', 300e4], ['furniture', '주방', 600e4]]), sise, thinRates);
    expect(r.missing.some(m => ['protect', 'cleaning', 'overhead', 'silicone'].includes(m.key))).toBe(false);
  });

  it('40평대(평형대 칸 없음)는 평형대 품목을 견주지 않는다', () => {
    const r = buildReport(make30([['bathroom', '욕실', 900e4], ['middledoor', '중문', 150e4]], { pyeong: 46 }), sise, RATES);
    expect(r.needs).toContain('band');
    expect(r.total).toBeNull();
    expect(r.rows.map(x => x.item)).toEqual(['middle-door']); // 전체 평형 칸만 있는 품목은 견준다
  });

  it('자료 파일의 평형대 비율은 모두 30건 이상', () => {
    for (const b of Object.values(RATES.bands)) expect(b.n).toBeGreaterThanOrEqual(MIN_SAMPLE);
  });
});

describe('금지 정보가 리포트에 나오지 않는다', () => {
  const secrets = ['홍길동', '010-1234-5678', '01012345678', '래미안', '101동', '1203호', '행복인테리어', '서울시 강남구 역삼동 123'];
  const input = make30([
    ['demolition', '철거 [업체] 행복인테리어 010-1234-5678', 300e4],
    ['bathroom', '욕실 홍길동 담당 래미안 101동 1203호', 1500e4],
    ['wallpaper', '도배 서울시 강남구 역삼동 123', 350e4],
    ['flooring', '바닥 01012345678', 400e4],
    ['electrical', '전기 홍길동', 300e4],
    ['furniture', '주방 행복인테리어', 600e4],
    ['woodwork', '목공', 400e4],
  ]);

  it('결과 어디에도 줄 글자가 없다', () => {
    const out = JSON.stringify(buildReport(input, sise, RATES));
    for (const s of secrets) expect(out).not.toContain(s);
  });

  it('결과의 이름은 모두 정해 둔 분류 이름이다', () => {
    const r = buildReport(input, sise, RATES);
    const allowed = new Set([
      ...ITEM_RULES.map(x => x.label),
      ...EXTRA_LINES.map(x => x.label),
      ...ITEM_RULES.flatMap(x => x.includes.map(([l]) => l.replace(/ 따로 적힘$/, ''))),
    ]);
    for (const x of [...r.rows, ...r.missing, ...r.asks, ...r.skipped]) expect(allowed.has(x.label)).toBe(true);
  });
});

describe('답변 근거에서 입력 꺼내기', () => {
  const post = { id: 1, pyeong: 34, trades: ['전체 올수리'] };
  it('공정 합계로 묶인 예전 답(basis.rows)은 grouped — 따로 안 적힌 항목을 내지 않는다', () => {
    const basis = { pyeong: 34, total: 52_000_000, main: { kind: 'turnkey' }, rows: [
      { name: '욕실·타일 합계', process: 'bathroom', amount: 9_000_000 },
      { name: '철거 합계', process: 'demolition', amount: 3_000_000 },
      { name: '도배 합계', process: 'wallpaper', amount: 3_500_000 },
    ] };
    const input = inputFromBasis(basis, post)!;
    expect(input.grouped).toBe(true);
    const r = buildReport(input, sise, RATES);
    expect(r.needs).toContain('detail');
    expect(r.missing).toEqual([]);
    expect(r.rows.length).toBe(3);
  });

  it('basis.report 가 있으면 그것을 먼저 쓴다', () => {
    const input = inputFromBasis({ report: { pyeong: 30, scope: 'full', estimateType: 'turnkey', vatMode: 'excluded', subtotal: 1e7, lines: [{ p: 'bathroom', n: '욕실', a: 1e7 }] }, rows: [] }, post)!;
    expect(input.pyeong).toBe(30);
    expect(input.grouped).toBeUndefined();
  });

  it('쓸 것이 없으면 null', () => {
    expect(inputFromBasis({ n: 10 }, post)).toBeNull();
  });
});

describe('섞여 적힌 줄', () => {
  it('"싱크대, 신발장" 한 줄이면 주방은 견주지 않고 까닭을 남긴다', () => {
    const r = buildReport(make30([['furniture', '가구 싱크대, 신발장', 780e4], ['bathroom', '욕실', 900e4]]), sise, RATES);
    expect(r.rows.find(x => x.item === 'kitchen')).toBeUndefined();
    expect(r.skipped).toContainEqual({ label: '주방 싱크대', why: 'mixed' });
  });
});
