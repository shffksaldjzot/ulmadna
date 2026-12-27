// ─────────────────────────────────────────────────────────
// start.mjs — 예약 작업(UlmadnaSiseRefresh)이 부르는 첫 단추
//
// 이 파일은 저장소 밖 C:\dotori\02_ulmadna\sise_refresh\ 에 복사돼 돈다(install-schedule.ps1 이 복사).
//   repo\   전용 클론. 운영자가 쓰는 ulmadna_v1 과 git 잠금까지 완전히 따로라 서로 방해하지 않는다
//   runs\   실행 기록(날짜마다 한 폴더, 최근 26개만)
// 하는 일: 겹쳐 돌기 막기 → 전용 클론을 최신 master 로 → node_modules 연결 → refresh.mjs 실행
//
//   node start.mjs             실제
//   node start.mjs --dry       커밋·전송 없이 비교표만
//   node start.mjs --approve   "숫자가 크게 바뀜"으로 멈춘 것을 보고 맞다고 판단했을 때
// ─────────────────────────────────────────────────────────
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOME = process.env.SISE_REFRESH_HOME || path.dirname(fileURLToPath(import.meta.url));
const V1 = 'C:/dotori/02_ulmadna/ulmadna_v1';
const NOTIFY = 'C:/dotori/09_moida09/scripts/notify-tori.mjs';
const REPO = path.join(HOME, 'repo');
const LOCK = path.join(HOME, '.lock');
const args = process.argv.slice(2);
const DRY = args.includes('--dry');

const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).replace(' ', '_').replaceAll(':', '');
const OUT = path.join(HOME, 'runs', `${stamp}${DRY ? '_dry' : ''}`);
fs.mkdirSync(OUT, { recursive: true });
const log = (s) => { console.log(s); fs.appendFileSync(path.join(OUT, 'start.log'), s + '\n'); };

function sh(cmd, a, cwd) {
  const r = spawnSync(cmd, a, { cwd, encoding: 'utf8', windowsHide: true, timeout: 10 * 60_000 });
  if (r.error || r.status !== 0) throw new Error(`${cmd} ${a[0]} 실패: ${(r.stderr || r.error?.message || '').trim().slice(-300)}`);
  return r.stdout.trim();
}

function prepare() {
  if (!fs.existsSync(path.join(REPO, '.git'))) {
    log('전용 클론 만들기');
    sh('git', ['clone', '--quiet', '--branch', 'master', sh('git', ['remote', 'get-url', 'origin'], V1), REPO], HOME);
    // 커밋 이름은 운영 저장소와 같게(Vercel 이 커밋 메일로 배포 권한을 본다)
    for (const k of ['user.name', 'user.email']) sh('git', ['config', k, sh('git', ['config', k], V1)], REPO);
  }
  spawnSync('git', ['rebase', '--abort'], { cwd: REPO, windowsHide: true }); // 지난 실행이 중간에 끊겼을 때
  sh('git', ['fetch', '--quiet', 'origin', 'master'], REPO);
  sh('git', ['checkout', '--quiet', '--force', '-B', 'master', 'origin/master'], REPO);
  const nm = path.join(REPO, 'node_modules');
  if (!fs.existsSync(nm)) fs.symlinkSync(path.join(V1, 'node_modules').replaceAll('/', '\\'), nm, 'junction');
  const script = path.join(REPO, 'scripts', 'refresh-estimates', 'refresh.mjs');
  if (!fs.existsSync(script)) throw new Error('갱신 코드가 아직 master 에 없음(feat/sise-weekly-refresh 를 합쳐야 함)');
  return script;
}

function fail(why) {
  log(`오류: ${why}`);
  const text = `⏸ 얼마드나 실제 견적 자료 갱신 멈춤\n사이트는 지난 자료 그대로예요.\n\n- ${why}\n\n기록: ${OUT}`;
  fs.writeFileSync(path.join(OUT, 'notify.txt'), text);
  if (!DRY && process.env.SISE_REFRESH_NO_SEND !== '1')
    spawnSync('node', [NOTIFY, text], { env: { ...process.env, NOTIFY_NO_USAGE: '1' }, windowsHide: true, timeout: 60_000 });
  process.exitCode = 1;
}

// 겹쳐 돌기 막기(두 시간 넘은 잠금은 죽은 것으로 본다)
try {
  if (fs.existsSync(LOCK) && Date.now() - fs.statSync(LOCK).mtimeMs > 2 * 3600_000) fs.rmSync(LOCK);
  fs.writeFileSync(LOCK, `${process.pid} ${new Date().toISOString()}`, { flag: 'wx' });
} catch {
  log('이미 도는 중 — 끝');
  process.exit(0);
}
try {
  const script = prepare();
  const r = spawnSync('node', [script, '--out', OUT, ...args], { cwd: REPO, stdio: 'inherit', windowsHide: true, timeout: 60 * 60_000 });
  if (r.error) fail(`갱신이 한 시간 안에 끝나지 않음(${r.error.code})`);
  else if (r.status === null || (r.status !== 0 && !fs.existsSync(path.join(OUT, 'notify.txt')))) fail(`갱신이 도중에 죽음(${r.signal ?? r.status})`);
  else process.exitCode = r.status;
} catch (e) {
  fail(e.message);
} finally {
  fs.rmSync(LOCK, { force: true });
  const runs = path.join(HOME, 'runs');
  for (const d of fs.readdirSync(runs).sort().slice(0, -26)) fs.rmSync(path.join(runs, d), { recursive: true, force: true });
}
