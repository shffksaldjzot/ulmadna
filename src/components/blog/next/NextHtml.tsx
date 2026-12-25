// 본문 html 한 덩어리를 그리면서, 심어 둔 자리 표시마다 "다음 걸음" 부품을 끼운다(2026-12-22).
// 부품이 없는 글은 예전과 똑같이 display:contents 한 덩어리로 그린다.
import { splitSlots, type BudgetForArea, type NextPlacement } from "@/lib/blog-next-steps";
import BudgetBox from "./BudgetBox";
import NextAsk from "./NextAsk";
import NextSise from "./NextSise";
import PathStrip from "./PathStrip";
import SaveKakao from "./SaveKakao";
import CalcGuideBox from "./CalcGuideBox";
import NextReport from "./NextReport";

export interface NextCtx {
  slug: string;
  placements: NextPlacement[];
  budget: { table: BudgetForArea[]; basisN: number } | null;
  share: { url: string; title: string; description?: string; image?: string; category?: string };
}

export function NextPart({ ctx, index, dl }: { ctx: NextCtx; index: number; dl?: string }) {
  const part = ctx.placements[index]?.part;
  if (!part) return null;
  switch (part.kind) {
    case "budget":
      return ctx.budget ? <BudgetBox table={ctx.budget.table} basisN={ctx.budget.basisN} slug={ctx.slug} /> : null;
    case "ask":
      return <NextAsk slug={ctx.slug} label={part.label} place={part.place} cat={part.cat} />;
    case "report":
      return <NextReport />;
    case "sise":
      return <NextSise slugs={part.slugs} />;
    case "path":
      return <PathStrip path={part.path} slug={ctx.slug} />;
    case "save":
      return <SaveKakao dlHtml={dl} slug={ctx.slug} {...ctx.share} />;
    case "guide":
      return <CalcGuideBox guide={part.guide} />;
  }
}

export default function NextHtml({ html, ctx }: { html: string; ctx: NextCtx | null }) {
  if (!ctx || ctx.placements.length === 0 || !html.includes("<!--nx-slot:")) {
    return <div style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: html }} />;
  }
  return (
    <>
      {splitSlots(html, ctx.placements).map((p, i) =>
        "html" in p ? (
          <div key={i} style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: p.html }} />
        ) : (
          <NextPart key={i} ctx={ctx} index={p.slot} dl={p.dl} />
        ),
      )}
    </>
  );
}
