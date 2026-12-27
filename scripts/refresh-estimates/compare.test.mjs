// 멈춤 기준 시험: node --test scripts/refresh-estimates/compare.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { bannedText, compare } from './compare.mjs';
import { FILES, LIMITS } from './config.mjs';

const load = (f) => JSON.parse(fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'));
const area = (t) => ({ firstTotal: t, firstWithVat: t * 1.1, new: { film: 150e4 } });
const base = () => ({
  ...Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, load(f)])),
  predict: { groups: [{ id: 'film', label: '필름' }], byArea: { 24: area(4300e4), 34: area(5600e4), 45: area(7000e4) } },
});
const PUB = ['full-remodel-30py', 'window'];
const codes = (edit, limits = LIMITS) => {
  const next = base();
  edit(next);
  const r = compare(base(), next, PUB, limits);
  return { changed: r.changed, codes: [...new Set(r.stops.map((s) => s.code))], hard: r.stops.some((s) => s.hard) };
};

test('같은 자료·날짜만 바뀐 자료는 변화 없음', () => {
  assert.deepEqual(codes(() => {}), { changed: false, codes: [], hard: false });
  assert.deepEqual(codes((n) => { n.sise.meta.builtAt = '2030-01-01'; n.pricebook.meta.builtAt = '2030-01-01'; }), { changed: false, codes: [], hard: false });
});
test('작은 변화는 통과한다', () => {
  assert.deepEqual(codes((n) => { n.sise.pages[0].median = Math.round(n.sise.pages[0].median * 1.02); }), { changed: true, codes: [], hard: false });
});
test('견적서 수·칸 건수가 줄면 멈춘다', () => {
  assert.deepEqual(codes((n) => { n.sise.meta.counts.estimates--; n.pricebook.meta.counts.estimates--; }).codes, ['count-drop']);
  assert.deepEqual(codes((n) => { n.sise.table[0].cells['30'].n--; }).codes, ['cell-drop']);
});
test('두 자료의 견적서 수가 다르면 깨진 것', () => {
  assert.equal(codes((n) => { n.pricebook.meta.counts.estimates++; }).hard, true);
});
test('공개 페이지는 6%, 나머지 칸은 10% 기준', () => {
  const bump = (slug, r) => codes((n) => { const p = n.sise.pages.find((x) => x.slug === slug); p.median = Math.round(p.median * r); }).codes;
  assert.deepEqual(bump('window', 1.08), ['median']);
  assert.deepEqual(bump('kitchen-30py', 1.08), []);
  assert.deepEqual(bump('kitchen-30py', 0.88), ['median']);
});
test('공개 페이지가 사라지면 깨진 것', () => {
  const r = codes((n) => { n.sise.pages = n.sise.pages.filter((p) => p.slug !== 'window'); });
  assert.ok(r.hard && r.codes.includes('published-lost'));
});
test('칸 이름이 사라지면 깨진 것', () => {
  assert.equal(codes((n) => { delete n.validation.range.p75; }).codes[0], 'schema');
});
test('계산기 합계 3%·단가표 25%·기본 켜짐 뒤집힘', () => {
  assert.deepEqual(codes((n) => { n.predict.byArea[34].firstTotal *= 0.96; }).codes, ['calc-total']);
  const bath = (n) => n.pricebook.groups.find((g) => g.id === 'bathroom');
  assert.deepEqual(codes((n) => { bath(n).extras.find((x) => x.id === 'cabinet').amount.fixed *= 1.5; }).codes, ['price']);
  assert.deepEqual(codes((n) => { const x = bath(n).extras[0]; x.defaultOn = !x.defaultOn; }).codes, ['default-flip']);
});
test('나가면 안 되는 글자를 찾는다', () => {
  for (const s of ['010-1234-5678', 'https://a.b', 'a@b.co', '빅데이터 기반']) assert.equal(bannedText({ s }).length, 1, s);
  for (const f of Object.values(FILES)) assert.deepEqual(bannedText(load(f)), [], f);
});
