// ─────────────────────────────────────────────────────────
// compare.mjs — 직전 자료와 새 자료를 견줘 "멈출 이유"와 "바뀐 숫자 표"를 만든다(파일·네트워크를 건드리지 않는 순수 함수)
//
// 입력 한 벌 = { sise, rates, pricebook, validation, predict }
//   predict 는 scripts/calc-pricebook/predict.cjs 가 실제 계산기 코드로 뽑은 평형별 금액 표
// 멈출 이유 = { code, hard, msg }
//   hard=true  자료가 깨졌다는 뜻 — 사람이 승인해도 올리지 않는다
//   hard=false 숫자가 크게 움직였다는 뜻 — 사람이 보고 맞으면 --approve 로 올릴 수 있다
// ─────────────────────────────────────────────────────────

const man = (won) => `${Math.round(won / 1e4).toLocaleString('ko-KR')}만`;
const mans = (m) => `${m.toLocaleString('ko-KR')}만`;
export const pct = (a, b) => (a === b ? 0 : a ? ((b - a) / Math.abs(a)) * 100 : Infinity);
export const signed = (v) => (Number.isFinite(v) ? `${v > 0 ? '+' : ''}${v.toFixed(1)}%` : '새 값');

/** 만든 날(builtAt)을 뺀 내용이 같은지 — 날짜만 바뀐 것은 변화가 아니다 */
export function sameContent(a, b) {
  const strip = (o) => JSON.stringify(o, (k, v) => (k === 'builtAt' ? undefined : v));
  return strip(a) === strip(b);
}

/** 자료 구조(칸 이름)의 집합. 목록은 한 겹으로 접는다. 묶음 이름처럼 값이 열쇠인 곳은 그대로 드러난다 */
export function shape(o, path = '', out = new Set()) {
  if (Array.isArray(o)) for (const x of o) shape(x, `${path}[]`, out);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) shape(v, `${path}.${k}`, out);
  else out.add(path);
  return out;
}

const at34 = (a) => (a ? (a.fixed || 0) + 34 * (a.perPyeong || 0) : null);

/** 단가표의 금액 줄을 { 열쇠: {label, value, unit, n, kind, on} } 로 편다. 평당 금액은 34평으로 계산해 견준다 */
export function priceLines(book) {
  const out = {};
  const put = (key, label, value, source, unit = 'won', on = null) => {
    if (value === null || value === undefined) return;
    out[key] = { label, value, unit, n: source?.n ?? null, kind: source?.kind ?? null, on };
  };
  for (const g of book.groups) {
    if (g.total) put(`${g.id}/total`, `${g.label} 기본 금액`, at34(g.total), g.totalSource);
    for (const o of g.choice?.options ?? []) {
      const key = `${g.id}/opt/${o.id}`;
      const label = `${g.label} · ${o.label}`;
      if (o.amount) put(key, label, at34(o.amount), o.source);
      else if (typeof o.factor === 'number') put(key, `${label}(배율)`, o.factor, o.source, 'x');
      else if (o.add) put(key, `${label}(차액)`, at34(o.add), o.source);
      else put(key, label, 0, o.source);
    }
    for (const x of g.qty ?? []) put(`${g.id}/qty/${x.id}`, `${g.label} · ${x.label} 한 ${x.unit}`, x.unitPrice, x.source);
    for (const x of g.extras ?? []) put(`${g.id}/x/${x.id}`, `${g.label} · ${x.label}`, at34(x.amount), x.source, 'won', x.defaultOn);
  }
  return out;
}

const COUNT_NAMES = { estimates: '견적서', full: '올수리', clean: '통과 묶음', ask: '물어보기 견적', lines: '견적 항목 줄' };
export const cells30 = (sise) => sise.table.flatMap((t) => Object.values(t.cells)).filter((c) => c.n >= 30).length;

export function compare(prev, next, published, L) {
  const stops = [];
  const hard = (code, msg) => stops.push({ code, hard: true, msg });
  const soft = (code, msg) => stops.push({ code, hard: false, msg });
  const T = { counts: [], pages: [], prices: [], totals: [], groups: [], rates: [], accuracy: [] };

  // ① 구조: 있던 칸 이름이 사라지면 깨진 것
  for (const k of ['sise', 'rates', 'pricebook', 'validation']) {
    const now = shape(next[k]);
    const lost = [...shape(prev[k])].filter((x) => !now.has(x));
    if (lost.length) hard('schema', `${k} 자료에서 칸이 사라짐: ${lost.slice(0, 5).join(', ')}${lost.length > 5 ? ` 등 ${lost.length}개` : ''}`);
  }
  // 두 자료가 같은 견적서 묶음으로 만들어졌는지(중간에 자료가 바뀌지 않았는지)
  if (next.sise.meta.counts.estimates !== next.pricebook.meta.counts.estimates)
    hard('mismatch', `시세 자료(${next.sise.meta.counts.estimates}장)와 단가표(${next.pricebook.meta.counts.estimates}장)의 견적서 수가 다름`);

  // ② 표본 수
  const pc = prev.sise.meta.counts;
  const nc = next.sise.meta.counts;
  for (const [k, name] of Object.entries(COUNT_NAMES)) {
    T.counts.push([name, pc[k], nc[k]]);
    // 항목 줄 수는 다시 판독하면서 줄을 합치면 줄 수 있어 표에만 적는다
    if (k !== 'lines' && nc[k] < pc[k] - L.countDrop) soft('count-drop', `${name} 수가 줄어듦: ${pc[k]} → ${nc[k]}`);
  }
  if (pct(pc.estimates, nc.estimates) > L.countJumpPct) soft('count-jump', `견적서 수가 한 번에 많이 늘어남: ${pc.estimates} → ${nc.estimates}`);
  for (const t of prev.sise.table) {
    const u = next.sise.table.find((x) => x.item === t.item);
    if (!u) continue; // 품목이 사라지면 아래 칸 수에서 걸린다
    for (const [b, c] of Object.entries(t.cells)) {
      if (u.cells[b].n < c.n - L.countDrop) soft('cell-drop', `${t.label} ${b === 'all' ? '전체' : `${b}평대`} 건수가 줄어듦: ${c.n} → ${u.cells[b].n}`);
    }
  }

  // ③ 공개 가능한 칸
  const c0 = cells30(prev.sise);
  const c1 = cells30(next.sise);
  T.counts.push(['30건 이상 칸', c0, c1], ['시세 자료 칸(페이지 단위)', prev.sise.pages.length, next.sise.pages.length]);
  if (c1 < c0) soft('cells30', `30건 이상 칸이 줄어듦: ${c0} → ${c1}`);
  const np = new Map(next.sise.pages.map((p) => [p.slug, p]));
  for (const p of prev.sise.pages) if (!np.has(p.slug)) soft('page-lost', `시세 칸이 사라짐: ${p.slug}(직전 ${p.n}건)`);
  for (const s of published) if (!np.has(s)) hard('published-lost', `공개 중인 시세 페이지가 자료에서 사라짐: ${s}`);

  // ④ 칸별 금액
  for (const p of prev.sise.pages) {
    const q = np.get(p.slug);
    if (!q) continue;
    const pub = published.includes(p.slug);
    const name = `${p.bandLabel} ${p.itemLabel}`;
    T.pages.push({ slug: p.slug, name, pub, n: [p.n, q.n], median: [p.median, q.median], p25: [p.p25, q.p25], p75: [p.p75, q.p75] });
    const dm = pct(p.median, q.median);
    const lim = pub ? L.publishedMedianPct : L.medianPct;
    if (Math.abs(dm) > lim) soft('median', `${name} 가운데 값 ${mans(p.median)} → ${mans(q.median)} (${signed(dm)}, 기준 ±${lim}%)`);
    for (const [k, nm] of [['p25', '25% 지점'], ['p75', '75% 지점']]) {
      const d = pct(p[k], q[k]);
      if (Math.abs(d) > L.rangePct) soft('range', `${name} ${nm} ${mans(p[k])} → ${mans(q[k])} (${signed(d)}, 기준 ±${L.rangePct}%)`);
    }
  }

  // ⑤ 단가표 줄
  const a = priceLines(prev.pricebook);
  const b = priceLines(next.pricebook);
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k];
    const y = b[k];
    if (!x || !y) {
      soft('price-lines', `단가표 줄이 ${x ? '사라짐' : '새로 생김'}: ${(x ?? y).label}`);
      continue;
    }
    if (x.on !== y.on) soft('default-flip', `단가표 "${x.label}"의 기본 상태가 바뀜: ${x.on ? '켜짐 → 꺼짐' : '꺼짐 → 켜짐'}`);
    if (x.kind !== y.kind) soft('source-kind', `단가표 "${x.label}"의 근거가 바뀜: ${x.kind} → ${y.kind}`);
    const d = pct(x.value, y.value);
    if (d === 0) continue;
    T.prices.push({ key: k, label: x.label, unit: x.unit, n: [x.n, y.n], value: [x.value, y.value], d });
    const small = x.unit === 'won' && Math.abs(y.value - x.value) < L.priceMinWon;
    const lim = Math.min(x.n ?? 0, y.n ?? 0) >= 30 ? L.pricePct : L.priceThinPct;
    const show = (v) => (x.unit === 'x' ? `×${v}` : man(v));
    if (!small && Math.abs(d) > lim) soft('price', `단가표 "${x.label}" ${show(x.value)} → ${show(y.value)} (${signed(d)}, 기준 ±${lim}%)`);
  }
  T.prices.sort((p, q) => Math.abs(q.d) - Math.abs(p.d));

  // ⑥ 계산기 대표 조합(실제 계산기 코드로 계산한 값)
  for (const area of ['24', '34', '45']) {
    const x = prev.predict.byArea[area];
    const y = next.predict.byArea[area];
    const d = pct(x.firstTotal, y.firstTotal);
    T.totals.push({ area, total: [x.firstTotal, y.firstTotal], vat: [x.firstWithVat, y.firstWithVat], d });
    if (!(Math.abs(d) <= L.calcTotalPct)) soft('calc-total', `계산기 ${area}평 첫 화면 합계 ${man(x.firstTotal)} → ${man(y.firstTotal)} (${signed(d)}, 기준 ±${L.calcTotalPct}%)`);
    if (area === '45') continue;
    for (const [g, v] of Object.entries(x.new)) {
      const w = y.new[g] ?? 0;
      const e = pct(v, w);
      const label = prev.predict.groups.find((z) => z.id === g)?.label ?? g;
      if (e !== 0) T.groups.push({ area, label, value: [v, w], d: e });
      if (Math.abs(w - v) >= L.priceMinWon && Math.abs(e) > L.calcGroupPct) soft('calc-group', `계산기 ${area}평 ${label} ${man(v)} → ${man(w)} (${signed(e)}, 기준 ±${L.calcGroupPct}%)`);
    }
  }

  // ⑦ 견적 비교 카드의 "따로 적힌 비율"
  for (const [band, r] of Object.entries(prev.rates.bands)) {
    const s = next.rates.bands[band];
    if (!s) continue; // 구조 검사에서 걸린다
    for (const x of r.lines) {
      const y = s.lines.find((z) => z.key === x.key);
      if (!y) continue;
      T.rates.push({ band, label: x.label, rate: [x.rate, y.rate], n: [r.n, s.n] });
      if (Math.abs(y.rate - x.rate) > L.ratePoint) soft('rate', `${band}평대 "${x.label}" 따로 적힌 비율 ${x.rate}% → ${y.rate}% (기준 ±${L.ratePoint}%p)`);
    }
  }

  // ⑧ 계산기 오차
  const v0 = prev.validation;
  const v1 = next.validation;
  for (const [name, x, y] of [['공정을 알 때 오차', v0.known.medianError, v1.known.medianError], ['첫 화면 오차', v0.first.medianError, v1.first.medianError]]) {
    T.accuracy.push([name, x, y]);
    if (y - x > L.errorPoint) soft('accuracy', `계산기 ${name}가 나빠짐: ${x}% → ${y}% (기준 +${L.errorPoint}%p)`);
  }
  for (const k of ['p25', 'p75']) {
    T.accuracy.push([`범위 띠 ${k} 배율`, v0.range[k], v1.range[k]]);
    if (Math.abs(v1.range[k] - v0.range[k]) > L.bandRatio) soft('band', `계산기 범위 띠 ${k} 배율 ${v0.range[k]} → ${v1.range[k]} (기준 ±${L.bandRatio})`);
  }

  const changed = ['sise', 'rates', 'pricebook', 'validation'].some((k) => !sameContent(prev[k], next[k]));
  return { stops, changed, tables: T };
}

/** 공개 저장소·화면에 나가면 안 되는 글자(전화·주소창 주소·메일, 운영자가 금지한 낱말) */
const BANNED = [
  ['전화번호', /01\d[-. ]?\d{3,4}[-. ]?\d{4}/], ['인터넷 주소', /https?:|www\./], ['메일 주소', /[\w.]+@[\w-]+\.\w/],
  ['금지 낱말', /빅데이터|업계 최대|실거래가|셀인|셀프\s*인테리어|네이버\s*카페/],
];
export function bannedText(obj) {
  const t = JSON.stringify(obj);
  return BANNED.filter(([, re]) => re.test(t)).map(([name]) => name);
}

/** 사람이 읽는 비교 표(마크다운) */
export function toMarkdown({ tables: T, stops, changed }, title) {
  const w = [`# ${title}`, ''];
  w.push(stops.length ? `## 멈춘 이유 ${stops.length}개` : `## 멈출 이유 없음${changed ? '' : ' · 바뀐 숫자 없음'}`, '');
  for (const s of stops) w.push(`- ${s.hard ? '[깨짐] ' : ''}${s.msg}`);
  const table = (head, rows) => w.push('', `| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`), '');
  const ab = ([x, y], f = (v) => v.toLocaleString('ko-KR')) => (x === y ? `${f(x)}` : `${f(x)} → ${f(y)}`);
  w.push('', '## 표본 수');
  table(['무엇', '직전', '새로'], T.counts.map(([n, x, y]) => [n, x.toLocaleString('ko-KR'), y.toLocaleString('ko-KR')]));
  w.push('## 시세 칸(만원, ★ = 공개 페이지)');
  table(['칸', '건수', '가운데 값', '변화', '25% 지점', '75% 지점'], [...T.pages].sort((x, y) => y.pub - x.pub)
    .map((p) => [`${p.pub ? '★ ' : ''}${p.name}`, ab(p.n), ab(p.median), signed(pct(...p.median)), ab(p.p25), ab(p.p75)]));
  w.push('## 계산기 첫 화면 합계(부가세 별도)');
  table(['평형', '직전', '새로', '변화'], T.totals.map((t) => [`${t.area}평`, man(t.total[0]), man(t.total[1]), `${t.d > 0 ? '+' : ''}${t.d.toFixed(2)}%`]));
  w.push('## 계산기 묶음 금액 중 바뀐 것');
  table(['평형', '묶음', '직전', '새로', '변화'], T.groups.map((g) => [`${g.area}평`, g.label, man(g.value[0]), man(g.value[1]), signed(g.d)]));
  w.push('## 단가표에서 바뀐 줄(평당 단가는 34평으로 계산)');
  table(['줄', '건수', '직전', '새로', '변화'], T.prices.map((p) => {
    const f = (v) => (p.unit === 'x' ? `×${v}` : `${(v / 1e4).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}만`);
    return [p.label, ab(p.n, (v) => v ?? '—'), f(p.value[0]), f(p.value[1]), signed(p.d)];
  }));
  w.push('## 견적 비교 카드: 따로 적힌 비율');
  table(['평형대', '항목', '비율(%)', '표본'], T.rates.map((r) => [`${r.band}평대`, r.label, ab(r.rate), ab(r.n)]));
  w.push('## 계산기 오차');
  table(['무엇', '직전', '새로'], T.accuracy);
  return w.join('\n');
}
