'use client';
// 2026-12-22: 견적 계산기 아래(첫 화면 밖)에 도토리 인테리어 컨설팅 배너(전국 고정 슬롯 AD-N) 1개 추가.
//   형아 지시 "컨설팅 배너·광고 띄워라" — 예전엔 홈에 없었다. 지역 광고(AD-H·AD-F, 스위치 꺼짐)와 별개.
// 2026-12-22: 통계 칸 "실제 견적서 분석" 숫자 옆에 오늘 증가분(estimateDelta)을 강조색 "+5"로 숫자와 같은 줄·아래선에 표시(0이면 안 보임).
//   2차: 숫자 뒤 "건+" → "건", 둘째 칸 "세부 공정 데이터"를 실제 세부 항목 줄 수(itemCount, 매일 갱신)로. 증가 표시 "▲" → "+".
//   3차: 첫째 칸도 실제 견적서 수 그대로(예: 833건) — "+1,000" 규칙 폐지(운영자 결정, 값은 page.tsx·estimateCount.ts).
//   형아 확정(10-03) 규칙 "매일 갱신 + 증가 표시"를 지킴. 설명 글자는 늘리지 않는다.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useCalculator } from '@/hooks/useCalculator';
import InputPanel from '@/components/calculator/InputPanel';
import ResultPanel from '@/components/calculator/ResultPanel';
import AdSlot from '@/components/ads/AdSlot';
import InteriorResourceLinks from '@/components/common/InteriorResourceLinks';
import ProcessTiles from '@/app/calc/ProcessTiles';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import Container from '@/components/layout/Container';
import CountUp from '@/components/CountUp';
import NationalHouseSlot from '@/components/ads/NationalHouseSlot';

// 통계 칸 숫자 + 오늘 증가분 "+N" — 숫자 바로 오른쪽 같은 줄, 글자 아래선(baseline)에 맞춘 강조색(간격 7px, 숫자 절반 크기).
// PC: 왼쪽에 같은 폭의 보이지 않는 짝을 둬서 숫자가 칸 가운데 그대로. 휴대폰: 숫자+증가분을 한 덩어리로 가운데 정렬.
function StatNumber({ value, delta }: { value: number; delta: number }) {
  const inc = delta > 0 ? `+${delta.toLocaleString()}` : '';
  return (
    <p className="inline-flex items-baseline gap-[7px] text-xl sm:text-3xl font-bold text-brown whitespace-nowrap">
      {inc && (
        <span aria-hidden="true" className="hidden sm:inline invisible text-xs sm:text-base font-bold leading-none tabular-nums">{inc}</span>
      )}
      <CountUp value={value} suffix="건" />
      {inc && (
        <span className="text-xs sm:text-base font-bold text-accent leading-none tabular-nums" aria-label={`오늘 ${delta}건 증가`}>{inc}</span>
      )}
    </p>
  );
}

// 서버(page.tsx)에서 집계해 넘겨주는 견적서 건수·세부 항목 줄 수와 오늘 증가분
export default function HomeClient({
  estimateCount,
  estimateDelta = 0,
  itemCount,
  itemDelta = 0,
}: {
  estimateCount: number;
  estimateDelta?: number;
  itemCount: number;
  itemDelta?: number;
}) {
  const { state, dispatch } = useCalculator();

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
        <ProcessTiles />
        {/* 물어보기 진입 카드(작게) — 받은 견적서가 적정한지 AI에게 물어보는 게시판 (2026년 10월 03일) */}
        <Link
          href="/ask"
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
      <main className="bg-white overflow-hidden">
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

            {/* 우측: 결과 패널 — 고정 너비, sticky */}
            <div className="w-full lg:w-[42%] min-w-0 overflow-hidden lg:sticky lg:top-[52px] lg:h-[calc(100vh-52px)] lg:overflow-y-auto">
              <ResultPanel input={state.input} output={state.output} dispatch={dispatch} />
            </div>
          </div>

          {/* 전국 고정 슬롯(AD-N) — 계산기 아래, 브랜드 소개 띠 위(2026-12-22). 휴대폰 320×100 / PC 728×90 */}
          <div className="py-6 lg:py-8">
            <NationalHouseSlot place="home" wide className="my-0!" />
          </div>
        </Container>
      </main>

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
              <span className="text-[10px] text-gray-400 shrink-0">예상 총 비용</span>
              <span className="text-lg font-bold text-brown truncate">
                {Math.round(state.output.total / 10000).toLocaleString()}만원
              </span>
            </div>
            {/* 우측: 평당가 + 맨위로(↑) 버튼 */}
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[11px] text-gold font-medium">
                평당 {Math.round(state.output.perPyeong / 10000).toLocaleString()}만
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

      {/* ───── 브랜드 스토리 + 통계 ───── */}
      {/* 2026-10-29: 안쪽 폭을 공용 Container(1120px)로 바꿔 PC에서 상단바와 가장자리를 맞춘다.
          모바일 모양은 그대로 — 바깥 띠의 좌우 16px(px-4)를 유지하고 Container 여백은 PC에서만 쓴다 */}
      <section className="bg-cream py-16 px-4 lg:px-0">
        <Container className="max-lg:px-0 flex flex-col lg:flex-row items-center gap-12">
          <div className="flex-1 max-w-lg">
            <p className="text-[10px] text-gold tracking-widest mb-4">얼마드나를 만든 이유</p>
            <h2 className="text-2xl font-bold text-brown leading-snug mb-4">
              실제 견적 데이터로<br />만든 계산기
            </h2>
            <p className="text-sm text-gray-500 leading-relaxed">
              실제 인테리어 현장에서 수집한 견적서 데이터를 분석하여
              공정별 시장 평균 단가를 산출했습니다.
              무료이고, 개인정보를 받지 않고, 숫자의 근거를
              투명하게 공개합니다.
            </p>
            <div className="mt-4 bg-amber/5 border border-amber/20 rounded-lg p-3">
              <p className="text-xs text-gray-500 leading-relaxed">
                <span className="text-amber font-medium">참고 안내 ·</span> 얼마드나의 견적 정보는 시장 평균 기반의 <strong>참고용 예상 금액</strong>입니다.
                실제 비용은 현장 상황, 자재 수급, 지역에 따라 달라질 수 있으니 반드시 인테리어 전문 업체와 상의하세요.
              </p>
            </div>
          </div>
{/* 시공 사례 이미지 제거됨 */}
        </Container>

        {/* 통계 — 2026-12-22 2차: 첫째 칸 "건+"의 "+" 제거, 둘째 칸은 고정 "1,000건+" → 실제 세부 항목 줄 수.
            두 칸 다 오늘 늘었으면 숫자 오른쪽 같은 줄·아래선에 강조색 "+N"(0이면 안 보임). 설명 글자는 늘리지 않는다.
            휴대폰은 다섯 자리 숫자 + "+N" 두 개가 360px에 들어가게 숫자를 text-xl(20px)로 한 단계 줄였다 */}
        <Container className="max-lg:px-0 mt-12 flex justify-center gap-4 sm:gap-7 lg:gap-20">
          <div className="text-center">
            <StatNumber value={estimateCount} delta={estimateDelta} />
            <p className="text-xs text-gray-400 mt-1">실제 견적서 분석</p>
          </div>
          <div className="text-center">
            <StatNumber value={itemCount} delta={itemDelta} />
            <p className="text-xs text-gray-400 mt-1">세부 공정 데이터</p>
          </div>
          <div className="text-center">
            <p className="text-xl sm:text-3xl font-bold text-brown whitespace-nowrap">100%</p>
            <p className="text-xs text-gray-400 mt-1">완전 무료</p>
          </div>
        </Container>
      </section>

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
