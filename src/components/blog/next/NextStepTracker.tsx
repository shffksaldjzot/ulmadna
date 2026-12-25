"use client";
// 글 안 "다음 걸음" 링크 누른 횟수 집계(화면엔 안 그림) — 2026-12-22
// 서버에서 그린 링크에는 onClick 을 달 수 없어서, 문서에 클릭 감시 하나만 걸고
// data-nx(자리 이름)가 붙은 링크를 누르면 GA 이벤트 next_step_click 을 보낸다.
//   place: budget_to_calc · ask_order · sise_card · path_step · calc_guide(계산기 길잡이 상자, 2026-12-23)
//          · report_upload(견적서 올려서 공정별 비교) · ask_defect(하자 사진 올려 물어보기) (2026-12-25) (예산 칸 평형·저장·카톡은 부품이 직접 보낸다)
//   slug : 지금 글 주소, to: 간 곳(카드·걸음 구분용)
import { useEffect } from "react";
import { track } from "@/lib/analytics";

export const NEXT_STEP_EVENT = "next_step_click";

export function NextStepTracker({ slug }: { slug: string }) {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("[data-nx]");
      if (!a) return;
      track(NEXT_STEP_EVENT, {
        place: a.getAttribute("data-nx") || "none",
        slug,
        to: a.getAttribute("data-nx-to") || undefined,
      });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [slug]);
  return null;
}
