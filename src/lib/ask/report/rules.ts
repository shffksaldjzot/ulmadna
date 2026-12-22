/**
 * 내 견적서 비교 — 줄 고르기 규칙
 *
 * 시세 자료 생성기(scripts/sise/build_sise.py · estimates_lib.py)와 **같은 규칙**을 TS로 옮긴 것.
 * 시세 페이지의 분포와 같은 방법으로 내 견적의 품목 금액을 뽑아야 견주는 의미가 있다.
 * 규칙을 바꾸면 파이썬 쪽도 같이 바꾸고 `python scripts/sise/build_report.py --data … --apply` 로
 * 시험 자료를 다시 만든다(rules.test.ts 가 두 쪽 결과를 견준다).
 *
 * 작성: 2026년 12월 22일
 */

/** 리포트 입력 — 작업자가 판독 결과에서 줄여 basis.report 에 넣는 모양(시험 자료도 같은 모양) */
export interface ReportLine {
  /** 판독기 공정 코드(bathroom, furniture …) */
  p: string;
  /** 줄 이름(판독 rawName + ' ' + stdName). 규칙 판정에만 쓰고 화면에는 내보내지 않는다 */
  n: string;
  /** 금액(원). 못 읽었으면 null */
  a: number | null;
}

export interface ReportInput {
  pyeong: number | null;
  /** 판독기가 읽은 공사 범위 */
  scope?: 'full' | 'partial' | null;
  /** 올린 사람이 고른 공사 범위(있으면 이것이 먼저) */
  scopeChoice?: 'full' | 'partial' | null;
  estimateType?: string | null;
  vatMode?: string | null;
  subtotal?: number | null;
  total?: number | null;
  lines: ReportLine[];
  /** 줄이 공정 합계로 묶여 있어 줄 이름을 못 쓰는 입력(예전 답의 basis.rows) */
  grouped?: boolean;
}

/** 규칙 계산용으로 다듬은 견적 한 부 */
export interface Est {
  py: number | null;
  base: number | null;
  f: number;
  full: boolean;
  items: { process: string; p0: string; name: string; amt: number | null }[];
  g: Record<string, number>;
}

const OTHER_TILE = /현관|베란다|발코니|세탁실|다용도|주방/;
const STORAGE = /신발장|현관장|붙박이|장롱|화장대|파우더|창고장|베란다.*장|발코니.*장|드레스룸|시스템\s*선반/;
const DOOR_INC = /방문|문짝|ABS|도어|문틀|문선/i;
const DOOR_EXC = /중문|현관|터닝|손잡이|경첩|도어락|스토퍼|철거|필름|페인트|가스켓|클로저/i;
const EXPANSION_WORK = /확장\s*공사|확장공사|(거실|방|주방|베란다|발코니)\s*확장|재확장|확장\s*\(|확장\s*-|확장_/;

/** 줄 다시 묶기(estimates_lib.RECLASS 와 같음) */
const RECLASS: [string, RegExp, RegExp | null, string][] = [
  ['bathroom', /방수|조적|젠다이/, null, 'plumbing'],
  ['woodwork', /중문/, null, 'middledoor'],
  ['woodwork', EXPANSION_WORK, null, 'expansion'],
  ['window', /터닝/, null, 'woodwork'],
  ['expansion', /단열|이보드|아이소핑크/, EXPANSION_WORK, 'woodwork'],
];

export function reclass(process: string, name: string): string {
  for (const [src, inc, exc, dst] of RECLASS) {
    if (process === src && inc.test(name) && !(exc && exc.test(name))) return dst;
  }
  return process;
}

const REAL_GROUPS: Record<string, string[]> = {
  demolition: ['demolition'], window: ['window'], bathroom: ['bathroom'], furniture: ['furniture'],
  woodwork: ['woodwork'], wallpaper: ['wallpaper'], flooring: ['flooring'], electrical: ['electrical'],
  film: ['film'], painting: ['painting'], middledoor: ['middledoor'], plumbing: ['plumbing'],
  aircon: ['aircon'], expansion: ['expansion'], misc: ['finishing', 'other'],
};
const CORE = ['demolition', 'bathroom', 'furniture', 'woodwork', 'wallpaper', 'flooring', 'electrical'];
const WIDE_MIN_PP = 100e4;
/** 올린 사람이 "집 전체"를 골랐어도 총액 비교를 하지 않는 평당 금액(시세 통과 묶음의 하한과 같음) */
export const FULL_MIN_PP = 70e4;

const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);

/** 입력 → 규칙 계산용 견적(estimates_lib.load 의 한 견적과 같은 계산) */
export function toEst(input: ReportInput): Est {
  const vat = input.vatMode ?? null;
  const total = num(input.total);
  const sub = num(input.subtotal);
  let base: number | null = sub && sub > 0 ? sub : total && vat === 'included' ? total / 1.1 : total;
  const items: Est['items'] = [];
  const proc: Record<string, number> = {};
  for (const l of input.lines) {
    const a = num(l.a);
    const p0 = l.p || 'other';
    const name = l.n || '';
    const p = reclass(p0, name);
    if (a !== null) proc[p] = (proc[p] ?? 0) + a;
    items.push({ process: p, p0, name, amt: a });
  }
  const isum = Object.values(proc).reduce((s, v) => s + v, 0);
  let f = vat === 'included' && total && isum > 0 && isum / total >= 0.97 ? 1 / 1.1 : 1;
  let fromItems = false;
  if (!(base && base > 0) && isum > 0) {
    f = vat === 'included' ? 1 / 1.1 : 1;
    base = isum * f;
    fromItems = true;
  }
  const g: Record<string, number> = {};
  for (const [k, ps] of Object.entries(REAL_GROUPS)) g[k] = ps.reduce((s, x) => s + (proc[x] ?? 0) * f, 0);
  const ncore = CORE.filter(k => g[k] > 0).length;
  const py = num(input.pyeong);
  let full = !!(input.estimateType === 'turnkey' && input.scope !== 'partial' && base && base > 0);
  if (full && fromItems && ncore < 5) full = false;
  const wide = !full && !['material_only', 'labor_only'].includes(input.estimateType ?? '') && ncore >= 6 && !!py && !!base && base / py >= WIDE_MIN_PP;
  return { py, base: base && base > 0 ? base : null, f, full: full || wide, items, g };
}

// ─── 품목(시세 ITEMS 와 같은 id) ───

type LineFn = (i: Est['items'][number]) => boolean;
const pos = (i: Est['items'][number]) => (i.amt ?? 0) > 0;

/** 시세 has(e, pat, procs, exc) */
function has(e: Est, pat: RegExp, procs: string[] | null = null, exc: RegExp | null = null): boolean {
  return e.items.some(i => pos(i) && (procs === null || procs.includes(i.process)) && pat.test(i.name) && !(exc && exc.test(i.name)));
}
const R = (s: string) => new RegExp(s, 'i');

export interface ItemRule {
  id: string;
  label: string;
  /** 시세 페이지 주소 앞부분(평형대 칸은 `${slug}-${band}py`, 전체 칸은 slug 그대로) */
  slug: string;
  allBand?: boolean;
  /** 평형대 칸이 없으면 "전체 평형" 칸으로 */
  alsoAll?: boolean;
  line: LineFn;
  keep?: (e: Est, a: number) => boolean;
  /** 이 품목 줄이 다른 품목과 한 줄에 섞여 적혀 금액을 가를 수 없는가(시세 규칙으로는 빠지는 줄). 리포트 전용 */
  mixed?: (e: Est) => boolean;
  /** 같이 적힌 항목(시세 includes 와 같은 이름) → 판정 */
  includes: [string, (e: Est) => boolean][];
}

export const ITEM_RULES: ItemRule[] = [
  {
    id: 'bathroom', label: '욕실', slug: 'bathroom',
    line: i => (i.p0 === 'bathroom' && !OTHER_TILE.test(i.name)) || (i.process === 'plumbing' && /방수|조적|젠다이/.test(i.name)),
    mixed: e => e.items.some(i => pos(i) && i.p0 === 'bathroom' && OTHER_TILE.test(i.name) && /욕실|화장실/.test(i.name)),
    includes: [
      ['방수 따로 적힘', e => has(e, R('방수'))],
      ['조적·젠다이', e => has(e, R('조적|젠다이'))],
      ['욕실장·거울장', e => has(e, R('욕실장|거울장|수건장|슬라이딩장'), ['bathroom'])],
      ['샤워 파티션·부스', e => has(e, R('파티션|샤워부스|샤워\\s*부스'), ['bathroom'])],
      ['욕조', e => has(e, R('욕조'), ['bathroom'], R('철거'))],
      ['줄눈 시공', e => has(e, R('줄눈|매지|케라폭시|에폭시'))],
    ],
  },
  {
    id: 'kitchen', label: '주방 싱크대', slug: 'kitchen',
    line: i => i.process === 'furniture' && !STORAGE.test(i.name),
    mixed: e => e.items.some(i => pos(i) && i.process === 'furniture' && STORAGE.test(i.name) && /싱크|씽크|주방/.test(i.name)),
    includes: [
      ['냉장고장', e => has(e, R('냉장고'), ['furniture'], R('철거'))],
      ['빌트인 가전(쿡탑·후드 등)', e => has(e, R('쿡탑|인덕션|하이라이트|식기세척|오븐|후드|전기레인지'), ['furniture', 'appliance'], R('배선|전용|단독|콘센트'))],
      ['키큰장', e => has(e, R('키큰'), ['furniture'])],
      ['아일랜드·식탁', e => has(e, R('아일랜드|식탁'), ['furniture'])],
    ],
  },
  {
    id: 'window', label: '샷시', slug: 'window', alsoAll: true,
    line: i => i.process === 'window',
    keep: (e, a) => !!e.py && a / e.py >= 20e4,
    includes: [
      ['방충망', e => has(e, R('방충'), ['window'])],
      ['창호 철거 따로 적힘', e => has(e, R('철거'), ['window'])],
      ['사다리차·양중', e => has(e, R('사다리|양중|스카이'), ['window'])],
    ],
  },
  {
    id: 'wallpaper', label: '도배', slug: 'wallpaper',
    line: i => i.process === 'wallpaper',
    includes: [
      ['벽면 밑작업(퍼티·부직포)', e => has(e, R('퍼티|부직포|밑작업|초배'))],
      ['천장 도배 따로 적힘', e => has(e, R('천장|천정'), ['wallpaper'])],
      ['기존 벽지 철거', e => has(e, R('철거|제거'), ['wallpaper'])],
    ],
  },
  {
    id: 'flooring', label: '바닥', slug: 'flooring',
    line: i => i.process === 'flooring',
    includes: [
      ['걸레받이 따로 적힘', e => has(e, R('걸레받이'), ['flooring'])],
      ['기존 바닥 철거', e => has(e, R('철거|샌딩'), ['flooring', 'demolition'], R('타일'))],
      ['바닥 수평·보수', e => has(e, R('수평|레벨|보수'), ['flooring'])],
    ],
  },
  {
    id: 'doors', label: '방문', slug: 'doors', allBand: true,
    line: i => i.process === 'woodwork' && DOOR_INC.test(i.name) && !DOOR_EXC.test(i.name),
    includes: [
      ['문틀까지 교체', e => has(e, R('문틀|틀\\s*포함|문선|/틀|\\+틀'), ['woodwork'], DOOR_EXC)],
      ['손잡이·경첩 따로 적힘', e => has(e, R('손잡이|경첩|스토퍼|도어스톱'), ['woodwork'], R('도어락'))],
      ['욕실 문 따로 적힘', e => has(e, R('욕실\\s*문|욕실문|화장실\\s*문|화장실문'), ['woodwork', 'bathroom'])],
    ],
  },
  {
    id: 'electrical', label: '전기·조명', slug: 'electrical',
    line: i => i.process === 'electrical',
    includes: [
      ['스위치·콘센트 교체', e => has(e, R('스위치|콘센트'), ['electrical'])],
      ['매립등', e => has(e, R('다운라이트|매입등|매립등'), ['electrical'])],
      ['간접조명', e => has(e, R('간접|라인조명|T5|티5'))],
      ['인덕션 전용 배선', e => has(e, R('인덕션|전용선|단독배선|단독 배선'), null, R('인덕션\\s*(쿡탑|설치$)|하이라이트'))],
      ['전체 배선 교체', e => has(e, R('배선\\s*(전체|교체)|전체\\s*배선|전기\\s*배선|배선공사|전선\\s*교체'), ['electrical'])],
      ['분전함·차단기', e => has(e, R('분전함|분전반|차단기|두꺼비'))],
    ],
  },
  {
    id: 'demolition', label: '철거', slug: 'demolition',
    line: i => i.process === 'demolition',
    includes: [
      ['폐기물 처리 따로 적힘', e => has(e, R('폐기물|잔재|반출'))],
      ['바닥(마루) 철거', e => has(e, R('마루|샌딩|바닥재\\s*철거|장판\\s*철거'), ['demolition'], R('타일'))],
      ['욕실 철거 따로 적힘', e => has(e, R('욕실|화장실'), ['demolition'])],
      ['확장부·날개벽 철거', e => has(e, R('확장|날개벽'), ['demolition'])],
    ],
  },
  {
    id: 'middle-door', label: '현관 중문', slug: 'middle-door', allBand: true,
    line: i => i.process === 'middledoor',
    includes: [
      ['3연동', e => has(e, R('연동'), ['middledoor'])],
      ['여닫이·미닫이(스윙·슬라이딩)', e => has(e, R('스윙|여닫이|슬라이딩|미닫이'), ['middledoor'])],
      ['가벽 따로 적힘', e => has(e, R('가벽'), ['middledoor'])],
    ],
  },
  {
    id: 'aircon', label: '시스템 에어컨', slug: 'system-aircon', allBand: true,
    line: i => i.process === 'aircon',
    includes: [
      ['배관·설치비 따로 적힘', e => has(e, R('배관|설치|드레인'), ['aircon'])],
      ['단내림 목공', e => has(e, R('단내림|커튼박스'), ['woodwork', 'aircon'])],
    ],
  },
  {
    id: 'expansion', label: '발코니 확장', slug: 'expansion', allBand: true,
    line: i => i.process === 'expansion',
    includes: [
      ['거실 확장', e => has(e, R('거실'), ['expansion'])],
      ['방 확장', e => has(e, R('방|침실'), ['expansion'], R('주방'))],
      ['주방 확장', e => has(e, R('주방'), ['expansion'])],
      ['단열 따로 적힘', e => has(e, R('단열|이보드|아이소핑크'), ['expansion', 'woodwork'])],
    ],
  },
  {
    id: 'film', label: '필름', slug: 'film',
    line: i => i.process === 'film',
    includes: [
      ['창틀(샷시) 필름', e => has(e, R('샷시|샤시|창호|창틀'), ['film'])],
      ['문·문틀 필름', e => has(e, R('문틀|문선|방문|도어'), ['film'])],
      ['현관문 필름', e => has(e, R('현관문|방화문'), ['film'])],
    ],
  },
  {
    id: 'closet', label: '붙박이장', slug: 'closet',
    line: i => i.process === 'furniture' && /붙박이|장롱/.test(i.name) && !/철거|필름/.test(i.name),
    includes: [
      ['신발장도 같이', e => has(e, R('신발장|현관장'), ['furniture'], R('철거|필름'))],
      ['화장대', e => has(e, R('화장대|파우더'), ['furniture'])],
    ],
  },
];

/**
 * 품목 금액(원, 부가세 별도). 줄이 없으면 undefined, 있지만 견주지 않는 경우(샷시 부분 교체)는 null.
 */
export function itemAmount(e: Est, rule: ItemRule): number | null | undefined {
  const a = e.items.filter(i => pos(i) && rule.line(i)).reduce((s, i) => s + (i.amt ?? 0), 0) * e.f;
  if (a <= 0) return undefined;
  if (rule.keep && !rule.keep(e, a)) return null;
  return a;
}

/**
 * "따로 안 적힌 항목"으로 보여 줄 같이 적힌 항목 — 작업 줄만(고르는 선택지인 냉장고장·욕조·아일랜드 같은 것은 뺌).
 * 값 = 같은 뜻의 집 전체 줄(EXTRA_LINES key)과 겹치면 그 key(한 번만 보여 주려고)
 */
export const WORK_INCLUDES: Record<string, string | null> = {
  '방수 따로 적힘': 'waterproof',
  '줄눈 시공': null,
  '창호 철거 따로 적힘': null,
  '사다리차·양중': null,
  '방충망': null,
  '벽면 밑작업(퍼티·부직포)': null,
  '천장 도배 따로 적힘': null,
  '걸레받이 따로 적힘': null,
  '기존 바닥 철거': null,
  '손잡이·경첩 따로 적힘': null,
  '스위치·콘센트 교체': null,
  '폐기물 처리 따로 적힘': 'waste',
  '배관·설치비 따로 적힘': null,
  '단열 따로 적힘': null,
};

/** 집 전체 공사에서 따로 적히는 줄(build_report.py EXTRA 와 같은 낱말) */
export const EXTRA_LINES: { key: string; label: string; re: RegExp }[] = [
  { key: 'protect', label: '보양', re: /보양/ },
  { key: 'cleaning', label: '입주 청소', re: /청소/ },
  { key: 'waste', label: '폐기물 처리', re: /폐기물|잔재|반출|폐자재/ },
  { key: 'waterproof', label: '방수', re: /방수/ },
  { key: 'overhead', label: '공과잡비·현장 관리', re: /공과|잡비|관리비|현장\s*관리|기업\s*이윤|이윤/ },
  { key: 'silicone', label: '실리콘·코킹', re: /실리콘|코킹/ },
];

export function hasExtra(e: Est, re: RegExp): boolean {
  return e.items.some(i => pos(i) && re.test(i.name));
}

/** 평형 → 시세 평형대 칸 */
export function bandOf(py: number | null): '20' | '30' | null {
  if (!py) return null;
  if (py >= 20 && py < 30) return '20';
  if (py >= 30 && py < 40) return '30';
  return null;
}
