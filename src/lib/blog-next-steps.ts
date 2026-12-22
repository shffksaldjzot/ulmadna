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
};

/** 끼울 부품 */
export type NextPart =
  | { kind: "budget" } // 공정별 예산 칸(홈 계산기 엔진)
  | { kind: "ask" } // 내 공정 순서 물어보기 한 줄
  | { kind: "sise"; slugs: string[] } // 실제 견적 비교 카드(/sise 카드와 같은 모양)
  | { kind: "save" } // 저장 · 카톡 보내기(내려받기 단추 옆)
  | { kind: "path"; path: string }; // 길잡이 띠

export type NextAt = string | { dl: number } | "end";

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
    if (typeof at === "string") {
      const k = out.indexOf(at);
      if (k < 0) return;
      out = out.slice(0, k + at.length) + slotMark(i) + out.slice(k + at.length);
      return;
    }
    let n = 0;
    out = out.replace(DL_RE, (m) => (n++ === at.dl ? m + slotMark(i) : m));
  });
  return out;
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
    if (pl && typeof pl.at === "object") {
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
  /** 공과잡비·이윤 등(만원) */
  overheadMan: number;
  overheadRate: number;
  /** 예상 금액(만원, 부가세 별도) — 홈 계산기 결과 카드 큰 숫자와 같은 값 */
  totalMan: number;
}

const toMan = (v: number) => Math.round(v / 10000);

/**
 * 평형 하나의 "홈 계산기 기본 상태" 숫자.
 * 홈 계산기에서 처음 평형을 누른 상태(빈 입력 → 평형 적용 → 연식 기본값으로 묶음 켜짐)와 똑같이 만든다.
 */
export function budgetFor(area: number): BudgetForArea {
  const out = calculate(applyArea(createDefaultInput(), area));
  const icons = new Map(pricebook.groups.map((g) => [g.id, g.icon]));
  return {
    area,
    lines: out.processes.map((p) => ({ id: p.id, name: p.name, icon: icons.get(p.id) ?? "doc", man: toMan(p.amount) })),
    overheadMan: toMan(out.overhead),
    overheadRate: out.overheadRate,
    totalMan: toMan(out.total),
  };
}

/** 예산 칸에 미리 계산해 넘길 평형들(계산기 평형 단추와 같은 목록) */
export function budgetTable(): BudgetForArea[] {
  return PRESET_AREAS.map((a) => budgetFor(a.pyeong));
}

/** 예산 칸 근거 건수 — 홈 계산기 "올수리 견적 N장 기준"과 같은 값 */
export const BUDGET_BASIS_N: number = pricebook.meta.counts.clean;
