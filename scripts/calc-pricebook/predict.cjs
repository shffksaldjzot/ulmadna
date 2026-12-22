// 단가표 검증용: 계산 엔진(새 v2 + 예전)을 실제 코드 그대로 돌려 평형별 묶음 금액 표를 뽑는다.
//   node scripts/calc-pricebook/predict.cjs --book <단가표.json> --out <결과.json>
// - 새 엔진: src/lib/calc-v2/engine.ts 를 그대로 변환해 실행한다(단가표 파일만 --book 으로 바꿔 끼움).
// - 예전 엔진: src/lib/calculator.ts(+ ulmadna_db.json). "지금 대비" 비교용.
// 운영 코드는 읽기만 한다. 변환한 파일은 out/_build 에 둔다.
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const ts = require(path.join(ROOT, 'node_modules', 'typescript'));
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const bookPath = path.resolve(arg('--book') || path.join(ROOT, 'src/data/calc-v2/pricebook.json'));
const outPath = path.resolve(arg('--out') || path.join(__dirname, 'out', 'predict.json'));
const B = path.join(__dirname, 'out', '_build');
fs.mkdirSync(B, { recursive: true });
const fwd = (p) => p.split(path.sep).join('/'); // 윈도 경로 구분자를 / 로

function transpile(srcRel, outName, rewrites) {
  const src = fs.readFileSync(path.join(ROOT, srcRel), 'utf8');
  let js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, resolveJsonModule: true } }).outputText;
  for (const [from, to] of rewrites) js = js.split(`require("${from}")`).join(`require("${to}")`);
  fs.writeFileSync(path.join(B, outName), js);
}
// 새 엔진
transpile('src/lib/calc-v2/pricebook.ts', 'pricebook.cjs', [
  ['@/data/calc-v2/pricebook.json', fwd(bookPath)],
  ['@/data/calc-v2/validation.json', fwd(path.join(ROOT, 'src/data/calc-v2/validation.json'))],
]);
transpile('src/lib/calc-v2/engine.ts', 'engine.cjs', [['./pricebook', './pricebook.cjs']]);
// 예전 엔진
transpile('src/lib/rationality.ts', 'rationality.cjs', []);
transpile('src/lib/calculator.ts', 'calculator.cjs', [['@/data/ulmadna_db.json', fwd(path.join(ROOT, 'src/data/ulmadna_db.json'))], ['./rationality', './rationality.cjs']]);
for (const k of Object.keys(require.cache)) if (k.startsWith(B)) delete require.cache[k];
const N = require(path.join(B, 'engine.cjs'));
const O = require(path.join(B, 'calculator.cjs'));

const out = { book: fwd(bookPath), overheadRate: N.pricebook.meta.overheadRate, groups: N.pricebook.groups.map((g) => ({ id: g.id, label: g.label })), byArea: {} };
const allOn = (inp) => ({ ...inp, groups: inp.groups.map((g) => ({ ...g, enabled: true })) });
for (let area = 15; area <= 60; area++) {
  const row = { new: {}, newByGrade: {}, old: {}, defaultOn: [] };
  for (const grade of ['basic', 'mid', 'premium']) {
    let inp = N.applyArea(N.createDefaultInput(grade), area);
    if (grade === 'mid') row.defaultOn = inp.groups.filter((g) => g.enabled).map((g) => g.id);   // 평형만 고른 직후 켜지는 묶음(연식 20년 이상)
    const r = N.calculate(allOn(inp));
    row.newByGrade[grade] = Object.fromEntries(r.processes.map((p) => [p.id, p.amount]));
  }
  row.new = row.newByGrade.mid;
  // 점검용: 묶음마다 가장 비싼 선택지 + 항목을 전부 켰을 때의 금액(실제 견적 분포를 벗어나지 않는지 본다)
  row.newMax = {};
  for (const g of N.pricebook.groups) {
    const choice = g.choice ? g.choice.options[g.choice.options.length - 1].id : undefined;
    const extras = Object.fromEntries(g.extras.map((x) => [x.id, true]));
    row.newMax[g.id] = N.calcGroup(g, { id: g.id, enabled: true, choice, qty: {}, extras }, area, 'premium').amount;
  }
  // 마감·청소 묶음을 견적서의 두 공정으로 갈라 본다: 도장(베란다 벽 코팅) / 마감·기타(보양·입주청소)
  const fin = N.pricebook.groups.find((g) => g.id === 'finish');
  const st = (extras) => ({ id: 'finish', enabled: true, qty: {}, extras });
  row.finishCoating = N.calcGroup(fin, st({ protect: false, cleaning: false }), area, 'mid').amount;
  row.finishMisc = N.calcGroup(fin, st({ coating: false }), area, 'mid').amount;
  // 예전 엔진: 공정을 전부 켠 중급(연식 계수 1.0)
  let oi = O.applyAreaChange(O.createDefaultInput('mid'), area);
  oi = { ...oi, processes: oi.processes.map((p) => ({ ...p, enabled: true, count: p.count || 1 })) };
  row.old = Object.fromEntries(O.calculate(oi).processes.map((p) => [p.id, p.amount]));
  // 예전 화면 숫자(평형만 고른 직후: 이윤 5% + 예비비 10% 포함)와 공사비
  const od = O.calculate(O.enableDefaultProcesses(O.applyAreaChange(O.createDefaultInput('mid'), area)));
  row.oldScreen = od.total; row.oldSubtotal = od.subtotal;
  out.byArea[area] = row;
}
fs.writeFileSync(outPath, JSON.stringify(out));
