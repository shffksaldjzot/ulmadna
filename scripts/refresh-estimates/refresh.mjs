// ─────────────────────────────────────────────────────────
// refresh.mjs — "실제 견적" 자료(시세·계산기 단가표·견적 비교 카드) 한 번 갱신
//
// [순서]
//   ① 견적 판독 자료를 임시 폴더에 복사(도는 중에 원본이 바뀌어도 네 생성기가 같은 자료를 읽게. 원본은 읽기만)
//   ② 생성: 단가표 → 계산기 오차 검증(단가표를 읽는다) → 시세 → 견적 비교 비율·시험 자료
//   ③ 검증: compare.mjs 의 멈춤 기준(config.mjs) + 타입 검사 + 관련 단위 시험
//   ④ 통과하면 자료 파일 4개만 커밋 → 최신 받기(rebase) → push → 배포 확인 → 텔레그램
//      하나라도 걸리면 커밋 없이 되돌리고 이유를 텔레그램으로. 바뀐 숫자가 없으면 조용히 끝
//
// [쓰는 법]  보통은 launcher/start.mjs 가 전용 작업 폴더에서 부른다
//   node scripts/refresh-estimates/refresh.mjs --dry            커밋·전송 없이 비교표만(파일은 되돌림)
//   node scripts/refresh-estimates/refresh.mjs --dry --keep     위와 같고 새 자료 파일을 작업 폴더에 남김
//   ... --approve     "숫자가 크게 바뀜"으로 멈춘 것을 사람이 보고 맞다고 했을 때(깨짐·시험 실패는 그래도 멈춤)
//   ... --out <폴더>  기록 폴더(report.md, result.json, notify.txt, run.log)
//
// 끝난 상태: 0 = 반영했거나 바뀐 것 없음 / 2 = 멈춤 / 1 = 오류
// ─────────────────────────────────────────────────────────
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { COMMIT_FIXTURE, DATA_DIR, FILES, FIXTURE, LIMITS, NOTIFY, SITE, TESTS } from './config.mjs';
import { bannedText, compare, pct, signed, toMarkdown } from './compare.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const has = (f) => process.argv.includes(f);
const DRY = has('--dry');
const KEEP = DRY && has('--keep');
const APPROVE = has('--approve');
const NO_SEND = DRY || process.env.SISE_REFRESH_NO_SEND === '1';
const outArg = process.argv.indexOf('--out');
const OUT = path.resolve(outArg > 0 ? process.argv[outArg + 1] : path.join(ROOT, 'scripts', 'refresh-estimates', 'out'));
fs.mkdirSync(OUT, { recursive: true });

const log = (s) => {
  const line = `[${new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' })}] ${s}`;
  console.log(line);
  fs.appendFileSync(path.join(OUT, 'run.log'), line + '\n');
};

/** 명령 실행. 실패하면 마지막 출력과 함께 오류 */
function run(name, cmd, args, opt = {}) {
  const r = spawnSync(cmd, args, {
    cwd: ROOT, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 28, timeout: 15 * 60_000,
    env: { ...process.env, PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1' }, ...opt,
  });
  if (r.error || r.status !== 0) {
    const tail = `${r.stdout || ''}\n${r.stderr || ''}`.trim().split('\n').slice(-25).join('\n');
    fs.appendFileSync(path.join(OUT, 'run.log'), tail + '\n');
    const e = new Error(`${name} 실패(${r.error?.code ?? `종료코드 ${r.status}`})`);
    e.tail = tail;
    throw e;
  }
  return r.stdout;
}
const git = (...a) => run(`git ${a[0]}`, 'git', a).trim();
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const DATA_FILES = Object.values(FILES);
const restore = () => git('checkout', 'HEAD', '--', ...DATA_FILES, FIXTURE);

/** 텔레그램(토리봇). 보낼 글은 늘 파일로도 남긴다. dry 이면 파일로만 */
function notify(text) {
  fs.writeFileSync(path.join(OUT, 'notify.txt'), text);
  if (NO_SEND) return log('알림은 파일로만 남김(notify.txt)');
  const r = spawnSync('node', [NOTIFY, text], { env: { ...process.env, NOTIFY_NO_USAGE: '1' }, encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  log(r.status === 0 ? '텔레그램 보냄' : `텔레그램 실패: ${(r.stderr || r.stdout || '').slice(0, 200)}`);
}

/** 판독 자료 복사. 쓰는 중이라 깨져 읽히는 파일이 있으면 30초 쉬고 다시(최대 3번) */
async function snapshot() {
  const dst = fs.mkdtempSync(path.join(os.tmpdir(), 'sise-refresh-'));
  for (let turn = 1; ; turn++) {
    let bad = '';
    let n = 0;
    for (const kind of ['extracted', 'posts']) {
      const base = path.join(DATA_DIR, kind);
      for (const d of fs.readdirSync(base, { withFileTypes: true })) {
        if (!d.isDirectory()) continue;
        const to = path.join(dst, kind, d.name);
        fs.mkdirSync(to, { recursive: true });
        for (const f of fs.readdirSync(path.join(base, d.name))) {
          if (!f.endsWith('.json')) continue;
          const body = fs.readFileSync(path.join(base, d.name, f), 'utf8');
          try { JSON.parse(body); } catch { if (kind === 'extracted') bad ||= `${d.name}/${f}`; }
          fs.writeFileSync(path.join(to, f), body);
          if (kind === 'extracted') n++;
        }
      }
    }
    if (!bad) { log(`판독 자료 ${n}개 복사`); return dst; }
    if (turn === 3) throw new Error(`판독 파일이 깨져 있음: ${bad}`);
    log(`깨진 판독 파일 ${bad} — 30초 뒤 다시`);
    await new Promise((r) => setTimeout(r, 30_000));
  }
}

const predict = (book, name) => {
  const to = path.join(OUT, `${name}.json`);
  run('계산기 대표 조합 계산', 'node', ['scripts/calc-pricebook/predict.cjs', '--book', path.resolve(book), '--out', to]);
  const v = readJson(to);
  fs.rmSync(to);
  return v;
};

/** 직전 자료 = 지금 커밋(HEAD)에 들어 있는 것 */
function previous() {
  const d = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, JSON.parse(git('show', `HEAD:${f}`))]));
  const tmp = path.join(OUT, '_prev_pricebook.json');
  fs.writeFileSync(tmp, JSON.stringify(d.pricebook));
  d.predict = predict(tmp, '_prev_predict');
  fs.rmSync(tmp);
  return d;
}

function publishedSlugs() {
  const src = fs.readFileSync(path.join(ROOT, 'src/lib/sise/data.ts'), 'utf8');
  const block = src.slice(src.indexOf('export const SISE_PUBLISHED'), src.indexOf('export const SISE_H1'));
  const slugs = [...block.matchAll(/\{ slug: '([^']+)', icon:/g)].map((m) => m[1]);
  if (!slugs.length) throw new Error('공개 시세 페이지 목록을 data.ts 에서 읽지 못함');
  return slugs;
}

/** 커밋 → 최신 받기 → push. 그 사이 블로그 발행기가 먼저 올리면 다시 받아서 최대 3번 */
function publish(message) {
  git('add', '--', ...DATA_FILES, ...(COMMIT_FIXTURE ? [FIXTURE] : []));
  if (!COMMIT_FIXTURE) git('checkout', 'HEAD', '--', FIXTURE);
  git('commit', '-m', message);
  for (let i = 1; ; i++) {
    try {
      git('pull', '--rebase', 'origin', 'master');
    } catch (e) {
      spawnSync('git', ['rebase', '--abort'], { cwd: ROOT, windowsHide: true });
      throw e;
    }
    try {
      git('push', 'origin', 'HEAD:master');
      return git('rev-parse', '--short', 'HEAD');
    } catch (e) {
      if (i === 3) throw e;
      log(`push 거절됨 — 최신을 다시 받아 재시도(${i})`);
    }
  }
}

/** 배포 확인: 만든 날과 새 건수가 화면에 나오는지(최대 10분), 공개 페이지가 모두 열리는지 */
async function deployed(next, slugs) {
  const get = async (p) => {
    try {
      const r = await fetch(`${SITE}${p}`, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
      return { ok: r.status === 200, body: await r.text() };
    } catch { return { ok: false, body: '' }; }
  };
  const date = next.sise.meta.builtAt.replaceAll('-', '.');
  const first = next.sise.pages.find((p) => p.slug === slugs[0]);
  const tries = Number(process.env.SISE_REFRESH_DEPLOY_TRIES || 40);
  for (let i = 0; i < tries; i++) {
    const [about, page] = [await get('/sise/about'), await get(`/sise/${slugs[0]}`)];
    if (about.body.includes(date) && page.body.includes(`${first.n}건`)) {
      const bad = [];
      for (const p of ['/', '/sise', ...slugs.map((s) => `/sise/${s}`)]) if (!(await get(p)).ok) bad.push(p);
      return bad.length ? `새 자료는 보이지만 안 열리는 화면: ${bad.join(', ')}` : '';
    }
    await new Promise((r) => setTimeout(r, 15_000));
  }
  return '사이트에서 새 자료가 아직 안 보임(배포 실패일 수 있음)';
}

/** 반영 알림: 숫자 몇 줄만 */
function appliedText(result, next, problem) {
  const T = result.tables;
  const c = Object.fromEntries(T.counts.map(([n, a, b]) => [n, [a, b]]));
  const rows = T.pages.filter((p) => p.pub && p.median[0] !== p.median[1])
    .map((p) => `- ${p.name}: ${p.median[0].toLocaleString('ko-KR')} → ${p.median[1].toLocaleString('ko-KR')}만원 (${signed(pct(...p.median))})`);
  const t34 = T.totals.find((t) => t.area === '34');
  return [
    `${problem ? '⚠️' : '✅'} 얼마드나 실제 견적 자료 갱신`,
    `견적서 ${c['견적서'].join(' → ')}장 · 30건 이상 칸 ${c['30건 이상 칸'].join(' → ')}개`,
    `계산기 34평 ${Math.round(t34.total[0] / 1e4).toLocaleString('ko-KR')} → ${Math.round(t34.total[1] / 1e4).toLocaleString('ko-KR')}만원`,
    ...(rows.length ? ['', '가운데 값이 바뀐 공개 시세', ...rows] : []),
    ...(problem ? ['', `확인 필요: ${problem}`] : []),
    '', `${SITE}/sise`,
  ].join('\n');
}
const stoppedText = (reasons) => [
  '⏸ 얼마드나 실제 견적 자료 갱신 멈춤',
  '사이트는 지난 자료 그대로예요.', '',
  ...reasons.slice(0, 6).map((r) => `- ${r}`),
  ...(reasons.length > 6 ? [`- 그 밖에 ${reasons.length - 6}개`] : []),
  '', `비교표: ${path.join(OUT, 'report.md')}`,
].join('\n');

async function main() {
  log(`시작 — ${DRY ? '시험(커밋·전송 없음)' : '실제'}${APPROVE ? ' · 큰 변화 승인됨' : ''} · ${git('rev-parse', '--short', 'HEAD')}`);
  if (git('status', '--porcelain', '--', ...DATA_FILES, FIXTURE)) throw new Error('자료 파일에 커밋 안 된 수정이 있음 — 덮어쓰지 않고 멈춤');
  const slugs = publishedSlugs();
  let snap;
  let done = false;
  try {
    const prev = previous();
    snap = await snapshot();
    const gen = (name, script) => { run(name, 'python', [script, '--data', snap, '--apply']); log(`생성: ${name}`); };
    gen('계산기 단가표', 'scripts/calc-pricebook/build_pricebook.py');
    gen('계산기 오차 검증', 'scripts/calc-pricebook/validate.py');
    gen('시세 자료', 'scripts/sise/build_sise.py');
    gen('견적 비교 자료', 'scripts/sise/build_report.py');

    const next = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, readJson(path.join(ROOT, f))]));
    next.predict = predict(FILES.pricebook, '_next_predict');
    const result = compare(prev, next, slugs, LIMITS);
    for (const [k, f] of Object.entries(FILES)) {
      const b = bannedText(next[k]);
      if (b.length) result.stops.push({ code: 'banned', hard: true, msg: `${f} 에 나가면 안 되는 글자: ${b.join(', ')}` });
    }
    // 타입 검사·단위 시험(시험 자료도 새로 만든 것으로 — 파이썬 규칙과 사이트 규칙이 같은지)
    const checks = [
      ['타입 검사(tsc)', 'node_modules/typescript/bin/tsc', ['--noEmit']],
      ['단위 시험(vitest)', 'node_modules/vitest/vitest.mjs', ['run', ...TESTS]],
    ];
    for (const [name, bin, args] of checks) {
      try { run(name, 'node', [bin, ...args]); log(`통과: ${name}`); } catch (e) {
        result.stops.push({ code: 'check', hard: true, msg: e.message });
      }
    }

    fs.writeFileSync(path.join(OUT, 'report.md'), toMarkdown(result, `실제 견적 자료 비교 — ${prev.sise.meta.builtAt} → ${next.sise.meta.builtAt}`));
    const blocking = result.stops.filter((s) => s.hard || !APPROVE);
    const status = blocking.length ? 'stopped' : result.changed ? 'pass' : 'nochange';
    fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify({ at: new Date().toISOString(), status, dry: DRY, approve: APPROVE, ...result }, null, 1));
    for (const s of result.stops) log(`멈춤 기준 걸림${blocking.includes(s) ? '' : '(승인됨)'}: ${s.msg}`);

    if (status === 'stopped') { notify(stoppedText(blocking.map((s) => s.msg))); process.exitCode = 2; }
    else if (status === 'nochange') log('바뀐 숫자 없음 — 커밋 없이 끝');
    else if (DRY) { notify(appliedText(result, next, '')); log('시험 통과 — 실제 실행이면 여기서 커밋·push'); }
    else {
      const [a, b] = [prev, next].map((x) => x.sise.meta.counts.estimates);
      const hash = publish(`chore(data): 실제 견적 자료 주간 갱신 — 견적서 ${a} → ${b}장(${next.sise.meta.builtAt})`);
      log(`push 완료 ${hash} — 배포 확인`);
      const problem = await deployed(next, slugs);
      log(problem || '배포 확인됨');
      notify(appliedText(result, next, problem));
    }
    done = KEEP;
  } catch (e) {
    log(`오류: ${e.message}`);
    notify(stoppedText([e.message]));
    process.exitCode = 1;
  } finally {
    if (snap) fs.rmSync(snap, { recursive: true, force: true });
    if (!done) restore();
  }
}

main().catch((e) => {
  log(`오류: ${e.message}`);
  notify(stoppedText([e.message]));
  process.exitCode = 1;
});
