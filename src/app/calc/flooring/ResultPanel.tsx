// ──────────────────────────────────────────────
// v1 허브 — 바닥재 계산기: 결과 패널
//
// 2026-09-27 지시서(계산기 단계 흐름 개선) 9장 — 도배 ResultPanel.tsx(1차 작업)가 이미
// 적용한 순서·규칙을 그대로 옮겨 왔다(3-13절):
//   1. 금액 범위(가장 큰 숫자) + "추정" 표시 + 중간값 한 줄
//   2. 수량 한 줄 — 제품 미정(assumed에 'product')이면 수량도 범위로 보여준다(unitsRange)
//   3. 면적·가정 한 줄(있을 때만) — "34평 · 84㎡ · 제품 미정" 또는 "34평 가정 · 제품 미정" 등
//   4. 기준 줄
//   (금액 바로 아래) 철거·걸레받이 스위치와 차액
//   5. 실별 보기(접힘) · 내역(접힘, 부자재 포함)
//   6. 공유·문의
//
// 공유 버튼 규칙(도배와 같음): 3단계(자재·제품·면적)가 전부 완료됐고, 'area'·'measuring'
// 가정이 안 남아 있을 때만 보인다. 베이·범위 조정 칩과 "제품 미정"은 공유를 막지 않는다.
//
// 만 원 미만 구성 항목 표기는 공용 costLineFormat.ts(원래 도배 전용이었으나 9장 작업으로
// _components/로 옮김)를 그대로 쓴다 — "× 0만" 같은 문구가 안 남게 원 단위로 보여준다.
//
// 작성일: 2026년 09월 10일
// 카드 통합 + 빈 상태 중복 제거: 2026년 09월 15일 (디자인 통일 작업 B)
// 결과 카드 순서 재배치 + 좁혀가기 연동(도배 방식 이식): 2026년 09월 27일 (지시서 9장)
// ──────────────────────────────────────────────

'use client';

import { withShareUtm } from '@/lib/share-utm';
import { trackShare } from '@/lib/share-track';
import { useEffect, useState, type ReactNode } from 'react';
import Card from '@/components/v1/Card';
import Collapsible from '@/components/v1/Collapsible';
import Button from '@/components/v1/Button';
import Disclaimer from '@/components/v1/Disclaimer';
import Toast, { showToast } from '@/components/v1/Toast';
import CalcContactCta from '../_components/CalcContactCta';
import { formatManRange, formatNum, toMan } from '@/lib/v1/money';
import { type FlooringFormState, encodeFlooringForm } from '@/lib/v1/flooringQuery';
import { trimFormForShare, describeAreaPair, type FlooringAssumption } from '@/lib/v1/flooringEngineInput';
import type { FlooringCalcResultDTO, FlooringRange } from '@/lib/v1/useFlooringCalc';
import { describeFlooringAreaAssumptionLine } from '../_components/assumptionText';
import { formatCostLineWithQty, formatUnitsRangeText } from '../_components/costLineFormat';
import CostSwitches from '../_components/CostSwitches';
import { dimTransitionStyle } from '../_components/dimTransition';
// GA4 — 결과 노출/구성 보기 펼침/공유 버튼 클릭 이벤트
import { track } from '@/lib/analytics';

export interface ResultPanelProps {
  /** 마지막 성공 결과 (물량·부자재·비용 구성 전부 포함) */
  result: FlooringCalcResultDTO | null;
  /** 결과 화면 큰 숫자에 쓰는 금액 범위(= result.cost.min~max) */
  range: FlooringRange | null;
  loading: boolean;
  error: string | null;
  /** true면 지금 보이는 값이 최신 입력 이전 값이라는 뜻(깜빡임 방지용 표시) */
  stale: boolean;
  /** 지금 보이는 result가 어떤 값을 가정해서 계산됐는지 */
  assumed: FlooringAssumption[];
  /** 3단계(자재·제품·면적/실측)가 전부 "손대서" 끝났는지 — 공유 버튼 노출 판정에 쓴다 */
  allDone: boolean;
  /** "결과 공유" 버튼이 링크를 만들 때 쓰는 현재 폼 상태 */
  form: FlooringFormState;
  /** 금액 아래 "기존 바닥재 철거" 토글 */
  onRemoveOldChange: (v: boolean) => void;
  /** 금액 아래 "걸레받이 교체" 토글 */
  onBaseboardChange: (v: boolean) => void;
  /** 결과 카드 바로 아래 광고 자리(AD-P 공정 스폰서). 결과가 보일 때만 계산기 화면이 넘긴다(2026-10-29) */
  adAfterCard?: ReactNode;
  /** 공유·문의 줄 아래 광고 자리(AD-R). 결과가 보일 때만 넘긴다(2026-10-29) */
  adAfterActions?: ReactNode;
}

export default function ResultPanel({
  result,
  range,
  loading,
  error,
  stale,
  assumed,
  allDone,
  form,
  onRemoveOldChange,
  onBaseboardChange,
  adAfterCard,
  adAfterActions,
}: ResultPanelProps) {
  const [toast, setToast] = useState<string | null>(null);

  // GA4 — 결과 카드가 실제로 화면에 보였을 때(result가 새로 생길 때마다) 1번 기록
  useEffect(() => {
    if (result) track('calc_result_view', { process: 'flooring' });
  }, [result]);

  // 3-13절: 첫 단계(자재)를 고르기 전에는 통째로 안 그린다. 자재는 골랐는데 계산 자체가
  // 실패했으면(드묾) 짧은 실패 문구만 보여준다.
  if (!result) {
    if (error) return <p className="t-body text-ink">계산에 실패했어요</p>;
    return null;
  }

  const { quantity, submaterials, cost } = result;
  const unitLabel = quantity.unit === '박스' ? '박스' : 'm';

  // 큰 숫자는 훅이 계산해 준 범위(범위가 없으면 이 결과 자체의 min~max)를 쓴다.
  const bigRange = range ?? { min: cost.min, max: cost.max };

  // 로딩 중이거나 이전 값을 보여주는 중이거나, 방금 계산이 실패해 예전 값을 그대로 보여주는
  // 중이면 카드 전체를 옅게 한다(도배와 같은 깜빡임 방지 규칙)
  const dim = loading || stale || !!error;

  // 간단(평형/㎡) 모드일 때만 "34평 · 84㎡" 병기가 뜻이 있다
  const areaPairText = quantity.inputMode === '평형' ? describeAreaPair(form) : null;
  const areaAssumptionLine = describeFlooringAreaAssumptionLine(
    areaPairText,
    assumed,
    form.kind === '장판' && form.thicknessMm ? `${form.thicknessMm}T` : null,
  );

  // 도배와 같은 규칙: 공유는 3단계가 전부 끝났고, 'area'·'measuring' 가정이 안 남아
  // 있을 때만 보인다. 베이·범위 조정 칩과 "제품 미정"은 공유를 막지 않는다.
  // 2026-09-30 지휘관 긴급 전달(중요 1) — 계산이 실패한 상태(error)에서는 옛 금액이
  // 그대로 남아 있어도 공유를 숨긴다(서버가 거절한 값을 공유하면 받는 사람이 다른
  // 금액을 보게 된다). 세 계산기 모두 같은 규칙으로 통일한다.
  const canShare = allDone && !error && !assumed.includes('area') && !assumed.includes('measuring');

  /** "결과 공유" — 모바일은 공유 시트가 있으면 그것부터, 아니면 링크 복사 */
  async function handleShare() {
    const url = `${window.location.origin}/calc/flooring/result?d=${encodeFlooringForm(trimFormForShare(form))}&ref=share&c=flooring`; // 2026-10-27: 공유 유입 표식(ref=share, c=공정) — 받은 사람이 열면 '공유로 들어옴'으로 센다
    const nav = navigator as Navigator & { share?: (data: ShareData) => Promise<void> };
    const sent = trackShare({ process: 'flooring', place: 'calc_input', method: typeof nav.share === 'function' ? 'native' : 'copy' });
    if (nav.share) {
      try {
        await nav.share({ title: '얼마드나 바닥재 계산 결과', url: withShareUtm(url, 'webshare', 'calc') }); // 2026-12-25 출처 표시(utm)
        sent.done();
        return;
      } catch (e) {
        sent.failed(e);
        if (e instanceof DOMException && e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(withShareUtm(url, 'copy', 'calc'));
      sent.done('copy');
      showToast(setToast, '링크를 복사했어요');
    } catch {
      showToast(setToast, '복사에 실패했어요');
    }
  }

  return (
    <>
      {error && <p className="text-[13px] text-danger mb-2">마지막 계산에 실패해 이전 값이에요</p>}
      {/* 2026-09-29 지적 3번: 흐려질 땐 즉시, 또렷해질 때만 150ms(dimTransitionStyle) */}
      <Card className={`transition-opacity ${dim ? 'opacity-60' : ''}`} style={dimTransitionStyle(dim)}>
        {/* 1. 금액 범위 + 중간값 + "추정" 표시 */}
        <div className="text-[34px] font-extrabold text-brown tabular-nums leading-[1.15] tracking-[-0.02em] whitespace-nowrap">
          {formatManRange(bigRange.min, bigRange.max)}
        </div>
        <p className="t-body font-semibold text-ink-2 tabular-nums flex items-center gap-2">
          중간 {toMan(cost.mid).toLocaleString('ko-KR')}만원
          {cost.mode === '산식' && (
            <span className="text-[13px] font-semibold text-brown bg-v1-badge-gold-bg border border-gold rounded-[4px] px-[10px] py-[2px] whitespace-nowrap">
              추정
            </span>
          )}
        </p>

        {/* 무엇이 든 금액인지 — 스위치와 차액(2026-12-27) */}
        <CostSwitches
          items={[
            {
              key: 'removeOld',
              label: '기존 바닥 철거',
              on: form.removeOld ?? true,
              onChange: onRemoveOldChange,
              amount: result.switches?.removeOld,
            },
            {
              key: 'baseboard',
              label: '걸레받이 교체',
              // 값이 없는 옛 공유 링크는 보낸 사람이 본 대로 "켬"
              on: form.baseboard ?? true,
              onChange: onBaseboardChange,
              amount: result.switches?.baseboard,
            },
          ]}
        />

        {/* 2. 수량 한 줄 — 제품 미정이면 범위로("19~46박스"), 최소=최대면 하나만.
            2026-09-27 저녁 지휘관 3차 검수 지적 8번: 면적은 정수로("68.1㎡" → "68㎡"),
            장 수 앞의 "총"은 뺀다("총 816장" → "816장"). */}
        {/* 2026-10-03 사장 지적 1번: 수량 요약 줄이 접힘 속 세부보다 흐려 보이던 문제 —
            크기(15px)·색(ink)은 그대로, 수량 숫자라 굵기만 600으로 올렸다 */}
        <p className="t-body font-semibold text-ink tabular-nums pt-1 flex flex-wrap gap-x-1">
          {[
            formatUnitsRangeText(quantity.units, quantity.unitsRange, unitLabel),
            `바닥 ${Math.round(quantity.floorSqm)}㎡`,
            ...(quantity.pieces != null ? [`${formatNum(quantity.pieces)}장`] : []),
          ].map((chunk, i, arr) => (
            <span key={i} className="whitespace-nowrap">
              {chunk}
              {i < arr.length - 1 ? ' ·' : ''}
            </span>
          ))}
        </p>
        {/* 3. 면적·가정 한 줄 */}
        {areaAssumptionLine && <p className="t-sub text-ink-2 tabular-nums">{areaAssumptionLine}</p>}

        {/* 4. 기준 줄 */}
        <p className="t-body text-ink tabular-nums">{cost.basisLine}</p>

        {/* 2026-10-03 사장 지적 1번: 접힘 속 세부는 "보조 정보"답게 13~14px·ink-2로 낮췄다
            (이름·안내문은 굵기 400, 금액류만 500). 글자 크기·굵기·색만 바뀌고 구조·문구·
            순서는 그대로다. */}
        <Collapsible title="실별 보기">
          <div className="flex flex-col">
            {quantity.byRoom.map((r, i) => (
              <div
                key={r.key}
                className={`h-11 flex items-center justify-between ${
                  i === quantity.byRoom.length - 1 ? '' : 'border-b border-v1-line-2'
                }`}
              >
                <span className="text-[14px] text-ink-2">{r.name}</span>
                <span className="text-[14px] font-medium text-ink-2 tabular-nums">
                  {formatNum(r.units)}
                  {unitLabel}{' '}
                  <span className="text-[12.5px] font-normal text-v1-text-disabled">{formatNum(r.floorSqm)}㎡</span>
                </span>
              </div>
            ))}
          </div>
        </Collapsible>

        {/* 내역 — 접어 둔다(2026-12-27). 부자재는 여기에 수량까지 있어 따로 한 번 더 적지 않는다.
            스위치는 금액 바로 아래(CostSwitches)로 올렸다 */}
        <Collapsible title="내역" onOpen={() => track('calc_detail_open', { process: 'flooring' })}>
          <div className="flex flex-col">
            {cost.breakdown.map((line, i) => (
              <div key={line.key} className={`py-[10px] ${i === cost.breakdown.length - 1 ? '' : 'border-b border-v1-line-2'}`}>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[14px] text-ink-2 min-w-0 truncate">{line.name}</span>
                  <span className="text-[14px] font-medium text-ink-2 tabular-nums whitespace-nowrap flex-none">
                    {formatCostLineWithQty(line, submaterials.map((m) => m.key))}
                  </span>
                </div>
                <p className="text-[12.5px] text-v1-text-disabled tabular-nums">{line.note}</p>
              </div>
            ))}
            <p className="text-[12.5px] text-v1-text-disabled pt-[10px]">소비자가 기준 · 부가세 포함</p>
          </div>
        </Collapsible>
      </Card>

      {/* 광고 자리 AD-P — 결과 카드 바로 아래(휴대폰·PC 같은 순서) */}
      {adAfterCard}

      {/* 6. 공유·문의 — 가정값이 남아 있으면(3단계를 다 안 끝냈으면) 공유는 숨긴다 */}
      <div className="flex flex-col gap-4 mt-4">
        {canShare && (
          <Button variant="secondary" fullWidth onClick={handleShare}>
            결과 공유
          </Button>
        )}
        <CalcContactCta />
        <Disclaimer />
      </div>
      {/* 광고 자리 AD-R — 공유·문의 줄 아래, 관련 글 위 */}
      {adAfterActions}
      <Toast message={toast} />
    </>
  );
}
