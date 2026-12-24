// ──────────────────────────────────────────────
// GA4 조회에서 봇 지문 빼기 — 2026-12-25 (서버 조회 전용, GA 속성 설정은 건드리지 않음)
//
// 지문 정의는 같은 폴더 ga-bot-fingerprints.json 한 곳.
//   - 블로그 파이프라인(blog_pipeline/src/ga.mjs: 아침 보고·급증 감시 등)도 이 파일
//     (ulmadna_v1/src/lib/ga-bot-fingerprints.json)을 먼저 읽고, 없을 때만 자기 사본을 쓴다.
//   - 두 파일이 어긋나면 ga-bots.test.ts 가 실패한다(사본이 있는 PC 에서만 비교).
//   - 지문을 고칠 땐 이 파일과 blog_pipeline/src/ga-bot-fingerprints.json 을 같이 고친다.
// GA Data API 는 한 요청에 측정기준(보고 칸 + 필터 칸, 서로 다른 이름) 9개까지라,
// 봇 필터를 붙여 넘치는 요청은 봇 필터 없이 보낸다(조회가 깨지는 것보다 낫다).
// ──────────────────────────────────────────────
import defs from './ga-bot-fingerprints.json';

export interface BotFingerprint {
  id: string;
  label?: string;
  match: Record<string, string>;
}

export const BOT_FINGERPRINTS: BotFingerprint[] = (defs.fingerprints as BotFingerprint[]).filter(
  (fp) => fp && fp.match && Object.keys(fp.match).length > 0,
);

export const GA_MAX_DIMS = 9;

type Expr = Record<string, unknown>;

export function botExclusionFilter(fps: BotFingerprint[] = BOT_FINGERPRINTS): Expr | null {
  if (!fps.length) return null;
  const one = (fp: BotFingerprint): Expr => {
    const exprs = Object.entries(fp.match).map(([fieldName, value]) => ({
      filter: { fieldName, stringFilter: { matchType: 'EXACT', value: String(value), caseSensitive: true } },
    }));
    return exprs.length === 1 ? exprs[0] : { andGroup: { expressions: exprs } };
  };
  return { notExpression: { orGroup: { expressions: fps.map(one) } } };
}

function filterFields(expr: unknown, out: Set<string>): Set<string> {
  if (!expr || typeof expr !== 'object') return out;
  const e = expr as { filter?: { fieldName?: string }; andGroup?: { expressions?: unknown[] }; orGroup?: { expressions?: unknown[] }; notExpression?: unknown };
  if (e.filter?.fieldName) out.add(e.filter.fieldName);
  for (const g of [e.andGroup, e.orGroup]) for (const x of g?.expressions ?? []) filterFields(x, out);
  if (e.notExpression) filterFields(e.notExpression, out);
  return out;
}

/** 보고 칸 + 필터 칸의 서로 다른 측정기준 수 */
export function countRequestDims(dimensions: { name: string }[] = [], dimensionFilter?: unknown): number {
  const s = filterFields(dimensionFilter, new Set());
  for (const d of dimensions) s.add(d.name);
  return s.size;
}

/** 기존 필터에 봇 제외를 AND 로 묶는다. 측정기준이 9개를 넘게 되면 기존 필터 그대로 */
export function withBotExclusion(
  dimensionFilter: unknown,
  dimensions: { name: string }[] = [],
  fps: BotFingerprint[] = BOT_FINGERPRINTS,
): unknown {
  const bot = botExclusionFilter(fps);
  if (!bot) return dimensionFilter;
  const merged = dimensionFilter ? { andGroup: { expressions: [dimensionFilter, bot] } } : bot;
  return countRequestDims(dimensions, merged) > GA_MAX_DIMS ? dimensionFilter : merged;
}
