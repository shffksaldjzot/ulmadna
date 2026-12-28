'use client';
// 2026-12-22: 견적 계산기 아래(첫 화면 밖)에 도토리 인테리어 컨설팅 배너(전국 고정 슬롯 AD-N) 1개 추가.
//   형아 지시 "컨설팅 배너·광고 띄워라" — 예전엔 홈에 없었다. 지역 광고(AD-H·AD-F, 스위치 꺼짐)와 별개.
// 2026-12-22: 통계 칸 "실제 견적서 분석" 숫자 옆에 오늘 증가분(estimateDelta)을 강조색 "+5"로 숫자와 같은 줄·아래선에 표시(0이면 안 보임).
//   2차: 숫자 뒤 "건+" → "건", 둘째 칸 "세부 공정 데이터"를 실제 세부 항목 줄 수(itemCount, 매일 갱신)로. 증가 표시 "▲" → "+".
//   3차: 첫째 칸도 실제 견적서 수 그대로(예: 833건) — "+1,000" 규칙 폐지(운영자 결정, 값은 page.tsx·estimateCount.ts).
//   4차(리디자인): "얼마드나를 만든 이유" 구역 전체를 DataBasisSection 으로 바꿨다 — 견적서 건수 칸은 빼고
//        세부 견적 항목 수 하나가 주인공, 설명 문단·노란 안내 상자 대신 아이콘 3개와 작은 안내 한 줄(운영자 지시).
//   형아 확정(10-03) 규칙 "매일 갱신 + 증가 표시"를 지킴. 설명 글자는 늘리지 않는다.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useCalculator } from '@/hooks/useCalculator';
// 홈 계산기 행동 측정(2026-12-23) — dispatch 를 감싸서 처음 손댄 때·켜고 끄기·결과 본 것을 GA 로
import { useCalcTracking } from '@/hooks/useCalcTracking';
import DwellTracker from '@/components/analytics/DwellTracker';
import InputPanel from '@/components/calculator/InputPanel';
import ResultPanel from '@/components/calculator/ResultPanel';
import { perPyeongWithVat, toMan } from '@/lib/calc-v2/vat';
import AdSlot from '@/components/ads/AdSlot';
import InteriorResourceLinks from '@/components/common/InteriorResourceLinks';
import ProcessTiles from '@/app/calc/ProcessTiles';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import Container from '@/components/layout/Container';
import DataBasisSection from '@/components/home/DataBasisSection';
import NationalHouseSlot from '@/components/ads/NationalHouseSlot';

// 서버(page.tsx)에서 집계해 넘겨주는 세부 공정 데이터 수(금액 있는 세부 항목 줄 수)와 오늘 증가분
export default function HomeClient({
  itemCount,
  itemDelta = 0,
  itemsUpdated = null,
}: {
  itemCount: number;
  itemDelta?: number;
  itemsUpdated?: string | null;
}) {
  const { state, dispatch: rawDispatch } = useCalculator();
  const dispatch = useCalcTracking(state, rawDispatch);

  // 결과 카드 가시성 추적 — 결과부 도달 시 모바일 하단 고정바 숨김 (v2 명세 §7.2)
  // ResultPanel.tsx의 #result-card 견적 카드가 뷰포트 10% 이상 보이면 hide, 위로 가면 다시 show
  const [isResultVisible, setIsResultVisible] = useState(false);

  useEffect(() => {
    const target = document.getElementById('result-card');
    if (!target) return;
    const observer = new IntersectionObserver(
      ([entry]) => setIsResultVisible(entry.isIntersecting),
      { threshold: 0.1 }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [state.output.total]); // 결과 카드가 새로 mount될 때(첫 견적 입력 시점)마다 재연결

  // 맨위로(↑) 버튼 — 부드러운 스크롤 (v2 명세 §2.4 · §7.1)
  const scrollTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  return (
    <>
      {/* ───── 헤더 — 홈·계산기·블로그 공용 상단바 (2026-09-15 디자인 통일 작업 A) ───── */}
      <SiteHeader />

      {/* AD-H: 헤더 ↔ 계산기 사이. 광고 전역 스위치가 꺼져 있는 동안은 collapse */}
      <AdSlot id="AD-H" />

      {/* ───── 한 줄 약속 + 살아있는 계산기 카드 ─────
          공용 컨테이너(Container)로 감싸서 왼쪽 시작선을 상단바 로고와 정확히 맞춘다. */}
      <Container className="pt-6 pb-2 lg:pt-8 lg:pb-4 flex flex-col gap-4">
        <p className="t-body text-ink-2">인테리어, 얼마 드나. 견적서 없이 바로 계산</p>
        <ProcessTiles from="home" />
        {/* 물어보기 진입 카드(작게) — 받은 견적서가 적정한지 AI에게 물어보는 게시판 (2026년 10월 03일) */}
        <Link
          href="/ask"
          data-track="calc_cta_click"
          data-track-process="home"
          data-track-target="ask"
          className="flex items-center justify-between gap-3 rounded-card border border-line bg-surface px-5 py-4 hover:border-accent transition-colors"
        >
          <span className="flex flex-col gap-1 min-w-0">
            <span className="t-body font-bold text-ink">견적서 받았는데 적정한지 궁금하면</span>
            <span className="t-sub text-ink-2">실제 견적서 자료로 AI가 답해요 · 물어보기</span>
          </span>
          <span className="t-body font-semibold text-accent flex-none" aria-hidden="true">→</span>
        </Link>
      </Container>

      {/* ───── 메인: 타일 + 입력 (55~60%) + 결과 (40~45%) ─────
          2026-09-15 형아 지시(추가): 흰 배경 띠는 풀블리드로 두되, 안의 제목·패널은
          공용 Container 안에 넣어서 좌우 가장자리가 위 카드들(로고·계산기 카드)과
          정확히 같은 x(모바일 20 / 데스크톱 112)에 오게 한다. InputPanel의 자체 내부
          여백(p-4/lg:p-8)은 그대로 두고(형아 지시: 안쪽 디자인은 손대지 않음), 바깥
          여백만 걷어낸다(아래 InputPanel.tsx의 lg:m-2 제거와 짝) — Container의 padding이
          곧 카드 바깥 가장자리가 되도록. */}
      {/* id="calc": 블로그 예산 칸 "세부 항목까지 조정하기"(/?a=34#calc)가 계산기로 바로 내려오게(2026-12-22) */}
      {/* PC 는 overflow-clip(2026-12-28): overflow-hidden 은 스크롤 상자를 만들어 안쪽 합계 카드의 sticky 를 막는다. 넘친 것을 자르는 모양은 같다 */}
      <main id="calc" className="bg-white overflow-hidden lg:overflow-clip scroll-mt-[52px]">
        <Container>
          {/* 견적 계산기 제목 — 타일 제목과 같은 정렬, 글자 단계만 새 정본(t-section) 적용 */}
          <div className="w-full lg:w-[58%] pt-2 pb-1">
            <h2 className="t-section text-ink">인테리어 견적 계산기</h2>
          </div>

          <div className="flex flex-col lg:flex-row">
            {/* 좌측: 입력 패널 — 고정 너비 */}
            <div className="w-full lg:w-[58%] min-w-0 overflow-hidden">
              <InputPanel input={state.input} output={state.output} dispatch={dispatch} />
            </div>

            {/* 우측: 결과 패널 — 고정 너비. 따라오는 것은 이 칸 전체가 아니라 합계 카드(#result-card)만이다(2026-12-28).
                칸 높이는 왼쪽 공정 목록과 같게 늘어나서, 맨 아래 공정까지 카드가 따라 내려간다 */}
            <div className="w-full lg:w-[42%] min-w-0 overflow-hidden lg:overflow-visible">
              <ResultPanel input={state.input} output={state.output} dispatch={dispatch} />
            </div>
          </div>

          {/* 전국 고정 슬롯(AD-N) — 계산기 아래, 브랜드 소개 띠 위(2026-12-22). 휴대폰 320×100 / PC 728×90 */}
          <div className="py-6 lg:py-8">
            <NationalHouseSlot place="home" wide className="my-0!" />
          </div>
        </Container>
      </main>

      {/* 묶음(공정)별로 화면에 보인 시간 — 계산기 범위(#calc) 안 data-dwell 구역마다(화면엔 안 그림) */}
      <DwellTracker pageType="home" slug="home" root="#calc" mode="attr" />

      {/* 절약 팁 섹션 제거됨 */}

      {/* 모바일 하단 고정바 — 1줄 압축 + 결과부 도달 시 숨김 (v2 명세 §7.1 · §7.2)
          * 표시 조건: 견적 있고(total>0) AND 결과 카드 미노출(스크롤이 입력부에 있음)
          * 라벨/평당가는 작게(10~11px), 금액(text-lg)만 큰 글씨로 가독성 유지
          * 우측 ↑ 버튼은 페이지 최상단으로 부드럽게 이동 (§2.4) */}
      {state.output.total > 0 && !isResultVisible && (
        <div
          className="lg:hidden fixed left-0 right-0 z-40 bg-white border-t border-gray-200 shadow-[0_-4px_12px_rgba(0,0,0,0.08)] px-4 py-2.5"
          // bottom-0 대신 공용 하단 탭(BottomTabs, 56px + 세이프에어리어) 위에 얹는다 — 겹침 방지
          style={{ bottom: 'calc(56px + env(safe-area-inset-bottom, 0px))' }}
        >
          <div className="flex items-center justify-between gap-3 max-w-[600px] mx-auto">
            {/* 좌측: 라벨(작게) + 금액(큰 글씨) 인라인 배치 */}
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span className="text-[10px] text-gray-400 shrink-0">부가세 포함</span>
              <span className="text-lg font-bold text-brown truncate">
                {toMan(state.output.totalWithVat).toLocaleString()}만원
              </span>
            </div>
            {/* 우측: 평당가 + 맨위로(↑) 버튼 */}
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[11px] text-gold font-medium">
                평당 {toMan(perPyeongWithVat(state.output.total, state.input.basic.area)).toLocaleString()}만
              </span>
              <button
                onClick={scrollTop}
                aria-label="맨 위로"
                className="w-8 h-8 rounded-full bg-cream hover:bg-gold/10 text-brown flex items-center justify-center transition-colors text-sm"
              >
                ↑
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 모바일 하단바 높이만큼 여백 — 하단바(~52px) + 공용 하단 탭(56px) 노출 중에만 */}
      {state.output.total > 0 && !isResultVisible && <div className="lg:hidden h-28" />}

      {/* 파트너 배너: 실제 스폰서 등록 전까지 숨김 */}

      {/* ───── 만든 이유 — 세부 견적 항목 수 중심 (2026-12-22 리디자인, 구역 전체는 DataBasisSection) ───── */}
      <DataBasisSection items={itemCount} itemsDelta={itemDelta} updated={itemsUpdated} />

      {/* ───── 인테리어 공사 자료실 (광고 자리 대체 — 2026년 06월 29일) ─────
          표준계약서·키스콘·건축물대장·하자분쟁·소비자원 등 공식 사이트 바로가기 */}
      <InteriorResourceLinks />

      {/* AD-F: 신뢰 섹션 ↔ 푸터 사이. 광고 전역 스위치가 꺼져 있는 동안은 collapse */}
      <AdSlot id="AD-F" />

      {/* ───── 푸터 — 공용 푸터(하단 탭 포함), 모든 페이지 동일 ─────
          사업자등록번호 등 상세 정보는 /about·/contact·/privacy·/terms에 있고
          공용 푸터가 그 페이지들로 링크한다(중복 대신 한 곳에서 관리). */}
      <SiteFooter />
    </>
  );
}
