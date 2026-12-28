// ──────────────────────────────────────────────
// 글 안 "다음 걸음" 부품 — 어느 글의 어느 자리에 무엇을 끼울지 정하는 설정 한 곳(2026-12-22)
//
// [왜] 긴 글은 검색으로 들어온 사람이 읽고 그냥 나가기 쉽다. 읽다가 그 질문이 떠오르는 자리마다
//      다음 행동(예산 보기·물어보기·실제 견적 비교·다음 글·저장)으로 가는 문을 글 안에 놓는다.
//      떠다니는 요소는 만들지 않는다. 글 본문 문장은 건드리지 않는다.
//
// [자리 잡는 법] at 값
//   - 문자열: 글 html 안에서 처음 나오는 그 글자 바로 뒤(예: 글에 이미 있는 표식 주석 "<!--/TABLE_A-->").
//     새 글에 넣을 때는 md 에 "<!--next:budget-->" 같은 짧은 주석 한 줄을 넣고 그 글자를 적으면 된다.
//   - { dl: n }: n번째(0부터) 내려받기 단추(<p class="blog-dl">) 옆 — 같은 줄에 붙는다(저장 단추용).
//   - "end": 본문 밖 글 끝(공유 단추 아래, 자주 묻는 질문 앞).
//   표식을 못 찾으면 그 부품은 조용히 빠진다(화면이 깨지지 않는다).
//
// [넓히는 법] NEXT_STEPS 에 글 주소 한 줄을 더한다. 길잡이 띠는 NEXT_PATHS 에 걸음을 적고,
//   그 길에 든 글마다 { at: "end", part: { kind: "path", path: "<길 이름>" } } 을 넣는다.
//   지금 글이 몇 번째 걸음인지는 주소로 알아서 찾는다.
// ──────────────────────────────────────────────

import { applyArea, calculate, createDefaultInput, pricebook } from "@/lib/calc-v2/engine";
import { PRESET_AREAS } from "@/lib/calc-v2/areas";
import { costRowsMan, toMan } from "@/lib/calc-v2/vat";

/** 길잡이 띠 한 걸음 */
export interface PathStep {
  label: string;
  href: string;
}

/** 길잡이 띠 — 이름 → 걸음들(순서대로) */
export const NEXT_PATHS: Record<string, { title: string; steps: PathStep[] }> = {
  banself: {
    title: "반셀프 길잡이",
    steps: [
      { label: "공정 순서", href: "/blog/banself-interior-construction-order" },
      { label: "공정별 예산", href: "/#calc" },
      { label: "기술자 구하기", href: "/blog/banself-finding-tradespeople" },
      // 반셀프는 기술자마다 따로 대금을 치르므로 공정별 대금 글을 띠에 둔다(업체 한 곳 계약 글은 이 글 본문에서 잇는다)
      { label: "대금 치르기", href: "/blog/banself-payment-by-trade" },
      { label: "준공 점검", href: "/blog/final-inspection-checklist" },
      { label: "하자·AS", href: "/blog/interior-defect-as-guide" },
    ],
  },
  // 잔금·하자 길잡이(2026-12-25) — 대금을 나눠 내고, 잔금 전에 점검하고, 남은 잔금으로 버티고, 하자보수를 요청하는 순서
  defect: {
    title: "잔금·하자 길잡이",
    steps: [
      { label: "중도금·잔금", href: "/blog/interior-payment-process-guide" },
      { label: "준공 점검", href: "/blog/final-inspection-checklist" },
      { label: "잔금 10%", href: "/blog/interior-delay-defect-final-payment-10-percent" },
      { label: "하자보수", href: "/blog/interior-defect-as-guide" },
    ],
  },
};

/** 끼울 부품 */
export type NextPart =
  | { kind: "budget" } // 공정별 예산 칸(홈 계산기 엔진)
  // 물어보기 한 줄 — 기본은 "내 공정 순서 물어보기"(반셀프 글). 하자 글은 글자·말머리·측정 이름만 바꿔 쓴다(2026-12-25)
  | { kind: "ask"; label?: string; place?: string; cat?: string }
  | { kind: "report" } // 견적서 올려서 공정별 비교 한 줄(물어보기 견적서 비교, 2026-12-25)
  | { kind: "sise"; slugs: string[] } // 실제 견적 비교 카드(/sise 카드와 같은 모양)
  | { kind: "save" } // 저장 · 카톡 보내기(내려받기 단추 옆)
  | { kind: "path"; path: string } // 길잡이 띠
  | { kind: "guide"; guide: CalcGuide }; // 계산기 길잡이 상자(비용 글 → 맞는 계산기, 2026-12-23)

/**
 * 자리
 *  - { guide: n }: 첫 금액 표가 끝난 뒤 처음 나오는 소제목(h2/h3) 바로 앞. 단 소제목(h2)이 n개 이상 지난 곳에서만 찾는다
 *    (글 중간 컨설팅 배너·실제 견적 분포 상자가 있는 첫 소제목 단락과 붙지 않게). 스포일러 상자 안은 건너뛴다.
 *  - { spot: n }: { guide: n } 과 같고, 그 뒤에 표가 없는 글이면 소제목(h2) n+1개가 끝난 곳(다음 h2 바로 앞)(2026-12-25)
 */
export type NextAt = string | { dl: number } | { guide: number } | { spot: number } | "end";

export interface NextPlacement {
  at: NextAt;
  part: NextPart;
}

/** 글 주소 → 놓을 부품과 자리 */
export const NEXT_STEPS: Record<string, NextPlacement[]> = {
  "banself-interior-construction-order": [
    { at: { dl: 0 }, part: { kind: "save" } },
    { at: "<!--/TABLE_A-->", part: { kind: "budget" } },
    { at: "<!--/TABLE_B-->", part: { kind: "ask" } },
    { at: "<!--/TABLE_C-->", part: { kind: "sise", slugs: ["bathroom-30py", "window", "system-aircon"] } },
    { at: "end", part: { kind: "path", path: "banself" } },
  ],
  "banself-finding-tradespeople": [
    { at: "<!--next:ask-->", part: { kind: "ask" } },
    { at: "end", part: { kind: "path", path: "banself" } },
  ],
  "banself-payment-by-trade": [
    { at: "<!--next:budget-->", part: { kind: "budget" } },
    { at: "end", part: { kind: "path", path: "banself" } },
  ],
  "interior-estimate-baseline": [
    // 평형대별 범위 표 바로 아래: 실제 견적 비교 카드(올수리 30평대·20평대, 욕실 30평대)
    { at: "<!--next:sise-->", part: { kind: "sise", slugs: ["full-remodel-30py", "full-remodel-20py", "bathroom-30py"] } },
    // 홈 계산기 안내 문단 아래: 공정별 예산 칸
    { at: "<!--next:budget-->", part: { kind: "budget" } },
  ],
};

export function nextStepsOf(slug: string): NextPlacement[] {
  return NEXT_STEPS[slug] ?? [];
}

// ──────────────────────────────────────────────
// 계산기 길잡이 상자(2026-12-23) — 조회 많은 비용 글 중간에서 글 주제에 맞는 계산기로 가는 짧은 상자.
//   글 파일은 고치지 않는다. 아래 GUIDE_SLUGS 에 든 글이면 guideFor() 규칙이 어떤 상자를 놓을지 정한다.
//   - 이미 "다음 걸음" 설정(NEXT_STEPS)이 있는 글은 건너뛴다(겹치지 않게).
//   - 컨설팅 배너·실제 견적 분포 상자가 있는 글은 둘째 소제목 단락부터 자리를 찾는다(배너와 본문 한 구역 이상 떨어지게).
//   - 누른 횟수: next_step_click place="calc_guide", to=간 곳.
// ──────────────────────────────────────────────

/** 길잡이 상자 한 개 */
export interface CalcGuide {
  /** 화면 한 줄(무엇을 계산하는지) */
  line: string;
  href: string;
  /** 누르는 곳 글자 */
  cta: string;
  icon: "calc" | "chart";
  /** 측정용 짧은 이름(wallpaper · flooring · tile · mortar · home · sise_window …) */
  to: string;
}

/** 실제 견적 비교 페이지 한 줄 상자(길잡이 상자와 같은 글자) — 공개 안 된 페이지면 null */
export function siseGuide(slug: string, label: string, sisePage: (slug: string) => number | null): CalcGuide | null {
  const n = sisePage(slug);
  if (!n) return null;
  return { line: `${label} 실제 견적서 ${n.toLocaleString("ko-KR")}건`, href: `/sise/${slug}`, cta: "비교하기", icon: "chart", to: `sise_${slug}` };
}

/**
 * 대상 글 — 최근 28일 조회 상위 30편(2026-12-23 GA 기준, 반셀프 기둥 글처럼 이미 다음 걸음이 있는 글은 규칙이 알아서 뺀다).
 * 넓히려면 글 주소를 한 줄 더한다.
 */
export const GUIDE_SLUGS: string[] = [
  "old-apartment-water-pipe-replacement-cost",
  "sink-cabinet-full-replacement-cost",
  "tile-construction-cost",
  "kitchen-countertop-material-cost",
  "toilet-replacement-cost",
  "room-door-replacement-cost",
  "vinyl-flooring-cost",
  "builtin-closet-cost-by-size",
  "window-glass-only-replacement-cost",
  "partial-wallpaper-cost",
  "curtain-blind-install-cost",
  "film-construction-cost",
  "movein-cleaning-cost",
  "electrical-cost",
  "ceiling-wallpaper-cost",
  "electrical-capacity-upgrade-cost",
  "refrigerator-cabinet-ventilation-gap",
  "tv-wall-mount-cost",
  "electrical-panel-breaker-upgrade-cost",
  "dishwasher-install-cost",
  "coffered-ceiling-lighting-design-cost",
  "kitchen-interior-cost",
  "system-aircon-install",
  "middle-door-cost",
  "builtin-closet-move-demolition",
  "kitchen-sink-drain-clogging-repair-cost",
  "pantry-shelf-cost",
  "bathroom-faucet-replacement-cost",
  "jangpan-brand-comparison",
  "tile-labor-vs-material-cost",
  "diamant-wallpaper-cost",
  "tile-type-material-price-comparison",
  "window-replacement-cost",
];

/** 공정별 계산기 상자(글 끝 계산기 카드·목차 아래 띠와 글자가 겹치지 않게 따로 쓴다) */
const CALC_GUIDES: Record<string, CalcGuide> = {
  wallpaper: { line: "우리 집 도배 롤수·비용", href: "/calc/wallpaper", cta: "계산하기", icon: "calc", to: "wallpaper" },
  flooring: { line: "우리 집 바닥재 박스 수·비용", href: "/calc/flooring", cta: "계산하기", icon: "calc", to: "flooring" },
  tile: { line: "우리 집 타일 박스 수·시공비", href: "/calc/tile", cta: "계산하기", icon: "calc", to: "tile" },
  mortar: { line: "레미탈·몰탈 포대 수", href: "/calc/mortar", cta: "계산하기", icon: "calc", to: "mortar" },
};

/** 홈 견적 계산기(평형별 공정 예산) */
const HOME_GUIDE: CalcGuide = { line: "우리 집 평형 공정별 예산", href: "/#calc", cta: "계산하기", icon: "calc", to: "home" };

/** 실제 견적 비교 페이지로 보낼 글(신호 낱말 → 페이지). 공개된 페이지만 쓴다(isPublished 로 한 번 더 확인) */
const SISE_GUIDES: { words: string[]; slug: string; label: string }[] = [
  { words: ["샷시", "창호", "window"], slug: "window", label: "샷시" },
  { words: ["시스템에어컨", "시스템 에어컨", "aircon"], slug: "system-aircon", label: "시스템 에어컨" },
];

export interface GuidePostInfo {
  slug: string;
  title: string;
  tags: string[];
  calculator: string[];
}

/**
 * 글 → 길잡이 상자(규칙). sisePage(slug) 는 공개된 실제 견적 비교 페이지의 건수를 돌려준다(없으면 null).
 *  1) 글에 공정 계산기가 붙어 있으면(도배 → 바닥재 → 타일 → 몰탈 순) 그 계산기
 *  2) 샷시·시스템 에어컨 글 → 실제 견적 비교 페이지("○○ 실제 견적서 N건")
 *  3) 집 전체·평당·올수리 글, 그 밖(배관·싱크대·변기·방문 등) → 홈 견적 계산기
 */
export function guideFor(post: GuidePostInfo, sisePage: (slug: string) => number | null): CalcGuide {
  for (const k of ["wallpaper", "flooring", "tile", "mortar"]) if (post.calculator.includes(k)) return CALC_GUIDES[k];
  const hay = `${post.slug} ${post.title} ${post.tags.join(" ")}`;
  for (const g of SISE_GUIDES) {
    if (!g.words.some((w) => hay.includes(w))) continue;
    const box = siseGuide(g.slug, g.label, sisePage);
    if (box) return box;
  }
  // 집 전체·평당·올수리 글과 맞는 공정 계산기가 없는 글은 모두 홈 견적 계산기(평형만 고르면 공정별 예산)
  return HOME_GUIDE;
}

/**
 * 이 글에 놓을 길잡이 상자 자리(없으면 빈 배열).
 * @param nearBanner 첫 소제목 단락에 컨설팅 배너나 실제 견적 분포 상자가 들어가는 글이면 true
 */
export function guidePlacements(post: GuidePostInfo, nearBanner: boolean, sisePage: (slug: string) => number | null): NextPlacement[] {
  if (!GUIDE_SLUGS.includes(post.slug) || NEXT_STEPS[post.slug]) return [];
  return [{ at: { guide: nearBanner ? 2 : 1 }, part: { kind: "guide", guide: guideFor(post, sisePage) } }];
}

// ──────────────────────────────────────────────
// 비용 글·하자 글로 넓히기(2026-12-25) — 글마다 적지 않고 제목 규칙으로 붙인다.
//   - NEXT_STEPS 에 적힌 글·계산기 길잡이 상자(GUIDE_SLUGS) 글은 건너뛴다(본문 안 다음 걸음이 이미 하나 있다).
//   - 비용 글: 아래 COST_RULES 중 처음 맞는 규칙 하나만(글 하나에 본문 안 다음 행동은 하나).
//     계산기 줄은 만들지 않는다 — 계산기가 붙은 글은 목차 아래·글 끝에 계산기 카드가 이미 있다.
//   - 하자 글: 증상·하자 글은 본문에 "하자 사진 올려 물어보기"(말머리 하자·AS), 잔금·하자 순서 글은 글 끝에 잔금·하자 길잡이 띠.
//   - 맞는 규칙이 없는 글에는 아무것도 붙이지 않는다.
//   - 자리: 첫 금액 표 아래 다음 소제목 앞({ spot }), 표가 없으면 둘째 소제목 단락 끝. 컨설팅 배너 글은 한 단락 더 뒤.
//   - 넓히는 법: 규칙의 낱말을 고치거나 규칙을 한 줄 더한다. 결과 목록은 시험(blog-next-steps.test.ts)이 확인한다.
// ──────────────────────────────────────────────

/** 비용 글 규칙이 붙이는 것 */
export type CostNext =
  | { kind: "sise_row"; slug: string; label: string } // 실제 견적 비교 한 줄(길잡이 상자 모양)
  | { kind: "sise_cards"; slugs: string[] } // 실제 견적 비교 카드
  | { kind: "budget" } // 공정별 예산 칸
  | { kind: "report" }; // 견적서 올려서 공정별 비교

export interface TopicRule {
  /** 규칙 이름(시험·보고용) */
  id: string;
  /** 제목에 모두 맞아야 하는 낱말 묶음(묶음마다 하나 이상) */
  all: RegExp[];
  /** 제목에 있으면 뺀다 */
  not?: RegExp;
}

export interface CostRule extends TopicRule {
  next: CostNext;
}

/** 비용 글 규칙 — 위에서부터 처음 맞는 것 하나 */
export const COST_RULES: CostRule[] = [
  {
    // 욕실 리모델링·덧방·철거 비용 → 욕실 실제 견적 비교 카드(30평대·20평대)
    id: "bath_sise",
    all: [/(욕실|화장실).*(리모델링|덧방|철거|건식|습식|공사|시공 과정|실제 견적)|욕조 철거/],
    not: /수전|환풍기|히터|누전|선반|줄눈|젠다이|미러|깨짐|후회|청소|부분 인테리어/,
    next: { kind: "sise_cards", slugs: ["bathroom-30py", "bathroom-20py"] },
  },
  {
    // 샷시 전체·부분 교체, 브랜드·창 종류 비교 → 샷시 실제 견적 비교 한 줄
    id: "window_sise",
    all: [/샷시|창호|이중창|시스템창/, /교체|비용|가격|비교|만원|만 원/],
    not: /방충망|필름|레일|롤러|유리|실측|동의|기간|창호 단열|방음창|차열|수명|도배/,
    next: { kind: "sise_row", slug: "window", label: "샷시" },
  },
  {
    // 시스템 에어컨 설치비·종류 비교 → 시스템 에어컨 실제 견적 비교 한 줄
    id: "aircon_sise",
    all: [/시스템 ?에어컨/, /비용|설치|가격|차이/],
    not: /전기요금|청소|후회/,
    next: { kind: "sise_row", slug: "system-aircon", label: "시스템 에어컨" },
  },
  {
    // 예산으로 어디까지 되나·예산 배분·부분 인테리어 조합 → 공정별 예산 칸
    id: "budget",
    all: [/인테리어/, /예산|천만원(으로|이면)|어디까지|부분 인테리어/],
    not: /^셀프|안내문|추가금|대출|예산별/,
    next: { kind: "budget" },
  },
  {
    // 견적서를 손에 쥔 사람이 읽는 글(견적서 보는 법·견적 비교·추가금·부가세·주간 실제 견적) → 견적서 올려서 공정별 비교
    id: "report",
    all: [
      /견적|인테리어|공사/,
      /견적서 (보는|읽는)|견적서 —|견적서 받고|견적서 줄|인테리어 견적 비교|견적 항목|정액 견적|추가 ?비용|추가금|저가 함정|견적 사이트|헤베당|실제 견적 \d+건 비교|부가세/,
    ],
    not: /커튼|블라인드|쉐이드|롤스크린|결함|지연/,
    next: { kind: "report" },
  },
  {
    // 평형별 집 전체(올수리) 비용 글 → 올수리 실제 견적 비교 카드(30평대·20평대)
    id: "full_sise",
    all: [/인테리어|리모델링|올수리|턴키/, /\d+평|\d+타입|평당|평형별/, /비용|가격|견적|만원|만 원|\d+억/],
    not: /구옥|빌라|단독|부분 인테리어|살면서|거주|보관이사|대출|필름|도배|장판|타일|욕실|주방|전기|샷시|커튼|가구|목공|차음|소음|난방|단열|순서|컨설팅|돈 아끼면|줄이는|후회/,
    next: { kind: "sise_cards", slugs: ["full-remodel-30py", "full-remodel-20py"] },
  },
];

/** 하자 글 — 증상·하자 판별 글(본문에 하자 사진 물어보기) */
export const DEFECT_ASK_RULE: TopicRule = {
  id: "defect_ask",
  all: [/하자|들뜸|들뜨|백화|AS 기준/],
  not: /리스크|하자 책임|하자담보|하자 총정리/,
};

/** 하자 글 — 잔금·하자 순서 글(글 끝 잔금·하자 길잡이 띠). 길에 든 글은 규칙과 상관없이 붙는다 */
export const DEFECT_PATH_RULE: TopicRule = {
  id: "defect_path",
  all: [/잔금|중도금|공사 지연|돈 주는 순서/],
};

/** 하자 사진 물어보기 한 줄 */
export const DEFECT_ASK_PART: NextPart = { kind: "ask", label: "하자 사진 올려 물어보기", place: "ask_defect", cat: "defect" };

export function matchRule(rule: TopicRule, title: string): boolean {
  return rule.all.every((re) => re.test(title)) && !(rule.not && rule.not.test(title));
}

/** 보고·시험용 글 갈래(제목 기준) — 하자 글이 먼저, 그다음 비용 글, 둘 다 아니면 null */
export const DEFECT_GROUP_RE = /하자|들뜸|들뜨|백화|AS|잔금|중도금|준공 (검수|점검|전)|분쟁|지연|환불|누수 책임|누수탐지|원상복구|누가 내나|피해|사기 수법/;
export const COST_GROUP_RE = /비용|가격|단가|견적|얼마|금액|\d+만 ?원|만원|시세/;
export function topicGroupOf(title: string): "defect" | "cost" | null {
  if (DEFECT_GROUP_RE.test(title)) return "defect";
  if (COST_GROUP_RE.test(title)) return "cost";
  return null;
}

/** 이 글에 붙는 규칙 이름들(보고·시험용) */
export function topicRulesOf(post: GuidePostInfo): string[] {
  if (NEXT_STEPS[post.slug] || GUIDE_SLUGS.includes(post.slug)) return [];
  const out: string[] = [];
  // 본문 안 다음 걸음은 하나 — 하자 판별 글이면 하자 사진 물어보기가 먼저, 아니면 비용 글 규칙
  if (matchRule(DEFECT_ASK_RULE, post.title)) out.push(DEFECT_ASK_RULE.id);
  else {
    const cost = COST_RULES.find((r) => matchRule(r, post.title));
    if (cost) out.push(cost.id);
  }
  const onPath = NEXT_PATHS.defect.steps.some((s) => s.href === `/blog/${post.slug}`);
  if (onPath || matchRule(DEFECT_PATH_RULE, post.title)) out.push(DEFECT_PATH_RULE.id);
  return out;
}

/**
 * 비용 글·하자 글 규칙으로 놓을 부품(없으면 빈 배열).
 * @param nearBanner 첫 소제목 단락에 컨설팅 배너나 실제 견적 분포 상자가 들어가는 글이면 true
 * @param sisePage 공개된 실제 견적 비교 페이지의 건수(없으면 null)
 */
export function topicPlacements(post: GuidePostInfo, nearBanner: boolean, sisePage: (slug: string) => number | null): NextPlacement[] {
  const ids = topicRulesOf(post);
  const at: NextAt = { spot: nearBanner ? 2 : 1 };
  const out: NextPlacement[] = [];
  for (const id of ids) {
    const cost = COST_RULES.find((r) => r.id === id);
    if (cost) {
      const n = cost.next;
      if (n.kind === "sise_row") {
        const g = siseGuide(n.slug, n.label, sisePage);
        if (g) out.push({ at, part: { kind: "guide", guide: g } });
      } else if (n.kind === "sise_cards") {
        const slugs = n.slugs.filter((s) => sisePage(s));
        if (slugs.length) out.push({ at, part: { kind: "sise", slugs } });
      } else if (n.kind === "budget") {
        out.push({ at, part: { kind: "budget" } });
      } else {
        out.push({ at, part: { kind: "report" } });
      }
    } else if (id === DEFECT_ASK_RULE.id) {
      out.push({ at, part: DEFECT_ASK_PART });
    } else if (id === DEFECT_PATH_RULE.id) {
      out.push({ at: "end", part: { kind: "path", path: "defect" } });
    }
  }
  return out;
}

/**
 * { spot: n } 자리 — 길잡이 상자 자리(findGuideSpot)를 먼저 찾고, 없으면(그 뒤에 표가 없는 글)
 * 소제목(h2) n+1개가 끝난 곳 = n+2번째 h2 바로 앞(스포일러 밖). 본문 중간 관련 글 상자가 바로 앞에 붙어 있으면 그 앞.
 * 그래도 없으면 -1(부품이 조용히 빠진다).
 */
export function findSpot(html: string, minH2: number): number {
  const k = findGuideSpot(html, minH2);
  if (k >= 0) return k;
  let from = 0;
  let seen = 0;
  for (;;) {
    const pos = html.indexOf("<h2", from);
    if (pos < 0) return -1;
    from = pos + 3;
    if (!outsideSpoiler(html.slice(0, pos))) continue;
    seen++;
    if (seen < minH2 + 2) continue;
    return beforeInlineRelated(html, pos);
  }
}

/** 자리 바로 앞에 본문 중간 관련 글 상자가 붙어 있으면 그 상자 앞으로 */
function beforeInlineRelated(html: string, pos: number): number {
  const rel = html.lastIndexOf('<aside class="blog-inline-related">', pos);
  if (rel >= 0 && html.slice(rel, pos).includes("</aside>") && !/<(p|h\d|div|ul|ol|table)[ >]/.test(html.slice(html.indexOf("</aside>", rel), pos))) {
    return rel;
  }
  return pos;
}

/** 스포일러 상자 밖인가(열린 수 = 닫힌 수) */
function outsideSpoiler(before: string): boolean {
  return before.split('<div class="blog-spoiler">').length - 1 === before.split("</label></div>").length - 1;
}

/**
 * 길잡이 상자를 놓을 글자 위치(못 찾으면 -1).
 * 소제목(h2)이 minH2 개 이상 지난 뒤 처음 나오는 표의 끝 → 그 뒤 처음 나오는(스포일러 밖) 소제목(h2/h3) 바로 앞.
 * 바로 앞에 본문 중간 관련 글 상자(.blog-inline-related)가 붙어 있으면 그 상자 앞에 놓는다(상자끼리 붙지 않게).
 */
export function findGuideSpot(html: string, minH2: number): number {
  // 소제목 minH2 개가 지난 곳부터 찾는다
  let from = 0;
  for (let i = 0; i < minH2; i++) {
    const k = html.indexOf("<h2", from);
    if (k < 0) return -1;
    from = k + 3;
  }
  const t = html.indexOf("</table>", from);
  if (t < 0) return -1;
  let at = t + "</table>".length;
  for (;;) {
    const m = /<h[23][ >]/.exec(html.slice(at));
    if (!m) return -1;
    const pos = at + m.index;
    if (outsideSpoiler(html.slice(0, pos))) {
      const rel = html.lastIndexOf('<aside class="blog-inline-related">', pos);
      if (rel >= 0 && html.slice(rel, pos).includes("</aside>") && !/<(p|h\d|div|ul|ol|table)[ >]/.test(html.slice(html.indexOf("</aside>", rel), pos))) {
        return rel;
      }
      return pos;
    }
    at = pos + 3;
  }
}

// ──────────────────────────────────────────────
// 본문 html 에 자리 표시 심기 / 자르기
// ──────────────────────────────────────────────

/** 본문에 심는 자리 표시(부품 번호 i) */
export const slotMark = (i: number) => `<!--nx-slot:${i}-->`;
const SLOT_RE = /<!--nx-slot:(\d+)-->/;
const DL_RE = /<p class="blog-dl">[\s\S]*?<\/p>/g;

/**
 * 본문 html 의 자리마다 표시를 심는다(글을 여러 덩어리로 나누기 전에 한 번).
 * "end" 자리는 본문 밖이라 건너뛴다. 못 찾은 자리도 건너뛴다.
 */
export function markSlots(html: string, placements: NextPlacement[]): string {
  let out = html;
  placements.forEach((pl, i) => {
    const at = pl.at;
    if (at === "end") return;
    if (typeof at === "object" && ("guide" in at || "spot" in at)) {
      const k = "guide" in at ? findGuideSpot(out, at.guide) : findSpot(out, at.spot);
      if (k < 0) return;
      out = out.slice(0, k) + slotMark(i) + out.slice(k);
      return;
    }
    if (typeof at === "string") {
      const k = out.indexOf(at);
      if (k < 0) return;
      out = out.slice(0, k + at.length) + slotMark(i) + out.slice(k + at.length);
      return;
    }
    let n = 0;
    const dl = at.dl;
    out = out.replace(DL_RE, (m) => (n++ === dl ? m + slotMark(i) : m));
  });
  return out;
}

/**
 * 본문 안에 물어보기 다음 걸음이 실제로 놓였는가(2026-12-26).
 *   놓였으면 글 끝 물어보기 카드(AskCta)를 그리지 않는다 — 같은 일을 두 번 권하지 않게.
 *   설정만 있고 본문에서 자리를 못 찾아 빠진 글은 false 라서 글 끝 카드가 그대로 남는다(물어보기가 하나도 없는 글이 안 생긴다).
 * @param marked markSlots 를 거친 본문 html
 */
export function bodyHasAsk(marked: string, placements: NextPlacement[]): boolean {
  return placements.some((p, i) => p.part.kind === "ask" && marked.includes(slotMark(i)));
}

/** 한 덩어리 html 을 자리 표시에서 나눈 조각 — html 조각과 부품 번호가 번갈아 온다 */
export type Piece = { html: string } | { slot: number; dl?: string };

/**
 * 자리 표시에서 html 을 나눈다. 저장 부품처럼 내려받기 단추 옆에 붙는 자리는
 * 바로 앞 내려받기 단추(<p class="blog-dl">…</p>)를 떼어 함께 넘긴다(dl) — 화면에서 한 줄로 묶는다.
 */
export function splitSlots(html: string, placements: NextPlacement[]): Piece[] {
  const out: Piece[] = [];
  let rest = html;
  for (;;) {
    const m = SLOT_RE.exec(rest);
    if (!m) break;
    let before = rest.slice(0, m.index);
    const slot = Number(m[1]);
    let dl: string | undefined;
    const pl = placements[slot];
    if (pl && typeof pl.at === "object" && "dl" in pl.at) {
      const k = before.lastIndexOf('<p class="blog-dl">');
      if (k >= 0) {
        dl = before.slice(k);
        before = before.slice(0, k);
      }
    }
    if (before) out.push({ html: before });
    out.push({ slot, dl });
    rest = rest.slice(m.index + m[0].length);
  }
  if (rest) out.push({ html: rest });
  return out;
}

// ──────────────────────────────────────────────
// 공정별 예산 칸 숫자 — 홈 계산기와 같은 엔진·단가표로 계산(값을 복사해 두지 않는다)
// ──────────────────────────────────────────────

export interface BudgetLine {
  id: string;
  name: string;
  icon: string;
  /** 만원(반올림) */
  man: number;
}

export interface BudgetForArea {
  area: number;
  lines: BudgetLine[];
  /** 공과잡비·이윤 등(만원) — 홈 계산기 결과 카드 내역 줄과 같은 값 */
  overheadMan: number;
  overheadRate: number;
  /** 부가세(만원) — 홈 계산기 결과 카드 내역 줄과 같은 값 */
  vatMan: number;
  /** 예상 금액(만원, 부가세 포함 — 2026-12-28) — 홈 계산기 결과 카드 큰 숫자와 같은 값 */
  totalMan: number;
}

/**
 * 평형 하나의 "홈 계산기 기본 상태" 숫자.
 * 홈 계산기에서 처음 평형을 누른 상태(빈 입력 → 평형 적용 → 연식 기본값으로 묶음 켜짐)와 똑같이 만든다.
 */
export function budgetFor(area: number): BudgetForArea {
  const out = calculate(applyArea(createDefaultInput(), area));
  const icons = new Map(pricebook.groups.map((g) => [g.id, g.icon]));
  // 합계·공과잡비·부가세는 홈 결과 카드와 같은 함수로 만든다. 묶음 줄은 홈처럼 부가세 전 금액
  const cost = costRowsMan(out);
  return {
    area,
    lines: out.processes.map((p) => ({ id: p.id, name: p.name, icon: icons.get(p.id) ?? "doc", man: toMan(p.amount) })),
    overheadMan: cost.overhead,
    overheadRate: out.overheadRate,
    vatMan: cost.vat,
    totalMan: cost.total,
  };
}

/** 예산 칸에 미리 계산해 넘길 평형들(계산기 평형 단추와 같은 목록) */
export function budgetTable(): BudgetForArea[] {
  return PRESET_AREAS.map((a) => budgetFor(a.pyeong));
}

/** 예산 칸 근거 건수 — 홈 계산기 "올수리 견적 N장 기준"과 같은 값 */
export const BUDGET_BASIS_N: number = pricebook.meta.counts.clean;
