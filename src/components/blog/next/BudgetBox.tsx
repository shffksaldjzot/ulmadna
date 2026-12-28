"use client";
// 글 안 공정별 예산 칸(2026-12-22) — 평형 단추를 누르면 그 평형의 홈 계산기 기본 상태 숫자가 묶음별로 뜬다.
// 숫자는 서버가 홈 계산기 엔진(calc-v2)으로 평형마다 미리 계산해 넘긴다(lib/blog-next-steps.ts budgetTable).
// 합계는 부가세 포함, 공정 줄은 부가세 전(2026-12-28, 홈 계산기와 같은 방식). 펼치면 공과잡비·부가세 줄까지 보인다.
// 휴대폰 한 화면에 들어오게 금액 큰 순으로 SHOW 줄만 보이고 나머지는 펼친다.
import { useRef, useState } from "react";
import Link from "next/link";
import CalcIcon from "@/components/calculator/icons";
import { track } from "@/lib/analytics";
import { VAT_RATE } from "@/lib/calc-v2/vat";
import type { BudgetForArea } from "@/lib/blog-next-steps";
import NxIcon from "./NxIcon";
import { NEXT_STEP_EVENT } from "./NextStepTracker";

const SHOW = 6;
const n = (v: number) => v.toLocaleString("ko-KR");

export default function BudgetBox({ table, basisN, slug, initial = 34 }: {
  table: BudgetForArea[];
  basisN: number;
  slug: string;
  initial?: number;
}) {
  const [area, setArea] = useState(initial);
  const [open, setOpen] = useState(false);
  const counted = useRef(false);
  const cur = table.find((t) => t.area === area) ?? table[0];
  if (!cur) return null;
  const rows = open ? cur.lines : cur.lines.slice(0, SHOW);
  // 접혀 있는 줄 수 = 남은 공정 + 공과잡비 + 부가세
  const more = cur.lines.length - SHOW + 2;

  const pick = (a: number) => {
    setArea(a);
    // 평형을 "처음" 누른 것만 센다(같은 글에서 여러 번 바꿔도 1번)
    if (!counted.current) {
      counted.current = true;
      track(NEXT_STEP_EVENT, { place: "budget_pyeong", slug, pyeong: a });
    }
  };

  return (
    <section className="nx nx-budget" aria-label="공정별 예산">
      <div className="nx-budget-head">
        <NxIcon name="calc" size={18} />
        <span>공정별 예산</span>
        <span className="nx-budget-vat">부가세 전</span>
      </div>
      <div className="nx-chips" role="radiogroup" aria-label="평형">
        {table.map((t) => (
          <button
            key={t.area}
            type="button"
            role="radio"
            aria-checked={t.area === area}
            className={"nx-chip" + (t.area === area ? " on" : "")}
            onClick={() => pick(t.area)}
          >
            {t.area}평
          </button>
        ))}
      </div>
      <ul className="nx-lines">
        {rows.map((l) => (
          <li key={l.id}>
            <CalcIcon name={l.icon} size={18} className="nx-line-ico" />
            <span className="nx-line-name">{l.name}</span>
            <span className="nx-line-amt">{n(l.man)}<small>만원</small></span>
          </li>
        ))}
        {open && (
          <>
            <li className="nx-line-oh">
              <CalcIcon name="doc" size={18} className="nx-line-ico" />
              <span className="nx-line-name">공과잡비·이윤 등 {Math.round(cur.overheadRate * 1000) / 10}%</span>
              <span className="nx-line-amt">{n(cur.overheadMan)}<small>만원</small></span>
            </li>
            <li className="nx-line-oh">
              <CalcIcon name="doc" size={18} className="nx-line-ico" />
              <span className="nx-line-name">부가세 {VAT_RATE * 100}%</span>
              <span className="nx-line-amt">{n(cur.vatMan)}<small>만원</small></span>
            </li>
          </>
        )}
      </ul>
      {cur.lines.length > SHOW && (
        <button type="button" className="nx-more" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? "접기" : `${more}줄 더 보기`}>
          {open ? <NxIcon name="up" size={18} /> : <><span>+{more}</span><NxIcon name="down" size={18} /></>}
        </button>
      )}
      <div className="nx-total">
        <span className="nx-total-lab">합계</span>
        <span className="nx-total-amt">{n(cur.totalMan)}<small>만원</small></span>
      </div>
      <div className="nx-basis">
        <NxIcon name="doc" size={14} />
        실제 견적 {n(basisN)}장 기준 · 부가세 포함
      </div>
      <Link
        href={`/?a=${cur.area}#calc`}
        className="nx-row-btn"
        data-nx="budget_to_calc"
        data-nx-to={String(cur.area)}
      >
        <NxIcon name="calc" size={18} className="nx-row-ico" />
        <span>세부 항목까지 조정하기</span>
        <NxIcon name="arrow" size={16} className="nx-row-arrow" />
      </Link>
    </section>
  );
}
