'use client';

// 홈 견적 계산기 결과 패널
// 2026년 12월 22일(실제 견적 기준 단가표로 교체하면서 바뀐 것)
//  - 큰 숫자 = 공사비 + 공과잡비·이윤 등 + 부가세 10%(2026년 12월 28일부터 부가세 포함). 예비비는 더하지 않는다.
//  - "합리적인 수준이에요" 배지와 예비비 선택을 없앴다(근거를 댈 수 없는 판정·숫자).
//  - 근거 표시: "올수리 견적 N장 기준" 알약 → 계산 근거 화면
//  - 범위 띠: 집 전체 공사 상태일 때 검증 견적 약 절반이 든 범위

import { useState, useRef } from 'react';
import type { EstimateAction, EstimateInput, EstimateOutput } from '@/lib/calc-v2/types';
import { pricebook, validation } from '@/lib/calc-v2/pricebook';
import { costRowsMan, perPyeongWithVat, toMan, withVat } from '@/lib/calc-v2/vat';
import { formatPerPyeong, formatWonExact, formatPercent } from '@/lib/format';
import type { HistorySnapshot } from '@/hooks/useCalculator';
import PdfDownload from './actions/PdfDownload';
import ExcelDownload from './actions/ExcelDownload';
import KakaoShare from './actions/KakaoShare';
import SaveEstimate from './actions/SaveEstimate';
import RangeBand from './results/RangeBand';
import BasisSheet from './results/BasisSheet';
import MissingChecklist from './results/MissingChecklist';
import AdSlot from '@/components/ads/AdSlot';
import CalcIcon from './icons';

interface ResultPanelProps {
  input: EstimateInput;
  output: EstimateOutput;
  dispatch: React.Dispatch<EstimateAction>;
}

const HOUSING_LABELS: Record<string, string> = {
  under10: '10년 미만', ten20: '10년 이상', over20: '10년 이상', // 2026-12-22 두 가지로(예전 10~20년 저장분도 10년 이상)
};

/** 평형대 이름(근거 견적 수를 찾는 열쇠) */
function bandOf(area: number): string {
  if (area < 20) return '10평대';
  if (area < 30) return '20평대';
  if (area < 40) return '30평대';
  if (area < 50) return '40평대';
  return '50평대+';
}

export default function ResultPanel({ input, output }: ResultPanelProps) {
  const [showAll, setShowAll] = useState(false);
  const [title, setTitle] = useState('');
  // SaveEstimate에서 "제목 입력 필요" alert 뜬 직후 자동 focus 이동을 위해 ref 보유
  const titleInputRef = useRef<HTMLInputElement>(null);
  const [showCompare, setShowCompare] = useState(false);
  const [history, setHistory] = useState<HistorySnapshot[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [showBasis, setShowBasis] = useState(false);
  // 이 평형대의 올수리 견적 수 — 40건 미만이면 "참고" 표시를 단다(40평대 24장, 10평대 12장 등)
  const bandN = validation.bands[bandOf(input.basic.area)] ?? 0;
  const thinBand = input.basic.area > 0 && bandN < 40;
  // 사람이 보는 금액은 전부 부가세 포함(2026-12-28). 내역 세 줄은 더하면 합계와 꼭 같다
  const cost = costRowsMan(output);
  const n = (v: number) => v.toLocaleString('ko-KR');
  const perPyeong = perPyeongWithVat(output.total, input.basic.area);

  const isEmpty = output.total === 0;

  return (
    // data-dwell: 홈 계산기 구역별 머문 시간(DwellTracker) — 결과 쪽 전체를 한 구역으로 센다
    <div className="bg-cream/50 p-4 lg:p-6 lg:h-full space-y-4" data-dwell="result" data-dwell-title="결과">
      {/* 빈 상태 안내 */}
      {isEmpty && (
        <div className="bg-white rounded-2xl p-8 shadow-sm border border-gray-100 text-center">
          <div className="w-16 h-16 rounded-2xl bg-cream mx-auto mb-4 flex items-center justify-center">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-gold">
              <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
          <h3 className="text-lg font-bold text-brown mb-2">견적을 시작해보세요</h3>
          <p className="text-sm text-gray-400 leading-relaxed">
            평형과 연식을 선택하고,<br />
            필요한 공정을 켜면<br />
            예상 견적이 바로 나와요.
          </p>
        </div>
      )}

      {/* 견적 제목 입력
          * ref: SaveEstimate가 제목 빈 채로 저장 시도 시 alert 후 자동 focus 이동 (UX) */}
      {!isEmpty && (
        <input
          ref={titleInputRef}
          type="text"
          // 견적서 제목은 사람이 쓴 글자라 화면 이용 모습 도구(Clarity)에서 가린다
          data-clarity-mask="true"
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder={`예: ${input.basic.area}평 거실 리모델링 A안`}
          maxLength={30}
          className="w-full px-4 py-3 text-sm rounded-2xl border border-gray-200 bg-white focus:border-gold focus:outline-none placeholder:text-gray-300"
        />
      )}

      {/* 견적 카드
          * id="result-card": 하단 고정바 숨김 판정용 IntersectionObserver 타겟 (v2 명세 §7.2)
          * PC: 공정을 만지는 동안 상단바(PC 65px) 바로 아래에 붙어 따라온다(2026-12-28). 아래 카드들은 이 카드 뒤로 지나간다 */}
      {!isEmpty && <div id="result-card" className="lg:sticky lg:top-[65px] lg:z-10 bg-white rounded-2xl p-6 shadow-sm border border-gray-100">
        <p className="text-xs text-gray-400 mb-3">
          {input.basic.area}평 · {HOUSING_LABELS[input.basic.housingType]}
        </p>

        <p className="text-3xl lg:text-4xl font-bold text-brown tracking-tight">
          {n(cost.total)}만원
          <span className="text-xs font-medium text-gray-400 tracking-normal ml-2">부가세 포함</span>
        </p>
        <p className="text-sm text-gray-400 mt-1">평당 {formatPerPyeong(perPyeong)}</p>

        {/* 근거 표시 — 누르면 계산 근거 화면 */}
        <button
          type="button"
          onClick={() => setShowBasis(true)}
          data-track="calc_cta_click" data-track-process="home" data-track-target="basis"
          className="mt-3 inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-gold/15 text-brown text-xs font-semibold hover:bg-gold/25 transition-colors"
        >
          <CalcIcon name="doc" size={14} />
          올수리 견적 {pricebook.meta.counts.clean.toLocaleString('ko-KR')}장 기준
          <CalcIcon name="chev" size={12} />
        </button>

        {/* 범위 띠(집 전체 공사 상태) / 부분 공사 안내 / 근거가 적은 평형 안내 */}
        {output.range ? (
          <RangeBand total={output.totalWithVat} range={{ low: withVat(output.range.low), high: withVat(output.range.high) }} />
        ) : (
          <p className="mt-3 text-xs text-gray-400">고른 공정만 계산 · 금액은 올수리 견적 기준</p>
        )}
        {thinBand && (
          <p className="mt-2 text-[11px] text-gray-400">{bandOf(input.basic.area)} 견적 {bandN}건 · 참고용</p>
        )}

        {/* 금액 구성 */}
        <div className="mt-4 pt-3 border-t border-gray-100 space-y-1.5 text-sm">
          <div className="flex justify-between"><span className="text-gray-500">공사비</span><span className="font-semibold text-brown tabular-nums">{n(cost.subtotal)}만원</span></div>
          <div className="flex justify-between"><span className="text-gray-500">공과잡비·이윤 등 {(output.overheadRate * 100).toFixed(1)}%</span><span className="font-semibold text-brown tabular-nums">{n(cost.overhead)}만원</span></div>
          <div className="flex justify-between"><span className="text-gray-500">부가세 10%</span><span className="font-semibold text-brown tabular-nums">{n(cost.vat)}만원</span></div>
          <div className="flex justify-between pt-1.5 border-t border-gray-100"><span className="font-bold text-brown">합계</span><span className="font-bold text-brown text-base tabular-nums">{n(cost.total)}만원</span></div>
        </div>
      </div>}

      {showBasis && <BasisSheet onClose={() => setShowBasis(false)} area={input.basic.area} />}

      {/* AD-T: 토탈 인테리어 스폰서(2026-10-29) — 견적 결과 카드 바로 아래.
          빈자리면 접혀서(광고 스위치 꺼짐 포함) 화면 변화 없음 */}
      {!isEmpty && <AdSlot id="AD-T" />}

      {/* 공정별 비용 비중 */}
      {!isEmpty && (
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
          <h3 className="text-xs font-bold text-brown mb-3 flex items-baseline justify-between">공정별 비용 비중<span className="text-[10px] font-medium text-gray-400">부가세 전</span></h3>
          <div className="space-y-2.5">
            {(showAll ? output.processes : output.processes.slice(0, 8)).map(p => (
              <div key={p.id} className="flex items-center gap-3">
                <span className="text-xs text-gray-500 w-20 shrink-0 truncate">{p.name}</span>
                <div className="flex-1 bg-gray-100 rounded-full h-2">
                  <div
                    className="bg-gold rounded-full h-2 transition-all duration-300"
                    style={{ width: `${p.percentage}%` }}
                  />
                </div>
                <span className="text-xs font-medium text-brown w-14 text-right">{formatWonExact(p.amount)}</span>
                <span className="text-[10px] text-gray-300 w-10 text-right">{formatPercent(p.percentage)}</span>
              </div>
            ))}
            {output.processes.length > 8 && (
              <button
                onClick={() => setShowAll(!showAll)}
                className="w-full text-center text-xs text-gold hover:text-brown py-1.5 transition-colors"
              >
                {showAll ? '접기 ▲' : `더보기 ▼ (+${output.processes.length - 8}개 공정)`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* 견적서에 빠지기 쉬운 항목 체크리스트(접힘) */}
      {!isEmpty && <MissingChecklist />}

      {/* AD-R: 공정별 비용 비중 카드 바깥, 결과 버튼 그리드 직전 (v2 명세 §4)
          - 그래프 "더보기" 펼침/접힘과 무관 (카드 형제이므로 카드 안 들어감) */}
      {!isEmpty && <AdSlot id="AD-R" />}

      {/* 다운로드/공유 */}
      {!isEmpty && (
        <div className="grid grid-cols-2 gap-2">
          <PdfDownload input={input} output={output} />
          <ExcelDownload input={input} output={output} />
          <KakaoShare input={input} output={output} />
          <SaveEstimate
            input={input}
            output={output}
            title={title}
            onTitleRequired={() => titleInputRef.current?.focus()}
          />
        </div>
      )}

      {/* 비교하기 */}
      {!isEmpty && (
        <button
          onClick={() => {
            try {
              const raw = localStorage.getItem('ulmadna-history');
              const parsed: HistorySnapshot[] = raw ? JSON.parse(raw) : [];
              setHistory(parsed);
            } catch {
              setHistory([]);
            }
            setSelectedIdx(null);
            setShowCompare(true);
          }}
          data-track="calc_cta_click" data-track-process="home" data-track-target="compare"
          className="w-full py-3 text-sm font-medium text-brown bg-white border border-brown/20 rounded-2xl hover:bg-cream transition-colors"
        >
          이전 견적과 비교하기
        </button>
      )}

      {/* 비교 모달 */}
      {showCompare && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40" onClick={() => setShowCompare(false)}>
          <div className="bg-white w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-5 space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-brown">견적 비교</h3>
              <button onClick={() => setShowCompare(false)} className="text-gray-400 hover:text-gray-600 text-lg">&times;</button>
            </div>

            {history.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-8">비교할 이전 견적이 없어요.<br/>견적을 변경하면 자동으로 기록돼요.</p>
            ) : (
              <>
                <div className="space-y-2">
                  <p className="text-[11px] text-gray-400">비교 대상 선택</p>
                  {history.map((h, i) => (
                    <button
                      key={h.timestamp}
                      onClick={() => setSelectedIdx(i)}
                      // 선택된 비교 대상 채움·테두리는 강조색(accent)으로 통일
                      className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs transition-all ${
                        selectedIdx === i ? 'border-accent bg-accent/5 text-accent' : 'border-gray-100 text-gray-600 hover:border-gold/50'
                      }`}
                    >
                      <span className="font-medium">{h.area}평 · {toMan(withVat(h.total)).toLocaleString()}만원</span>
                      <span className="text-gray-300 ml-2">{new Date(h.timestamp).toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                      {/* 계산 기준이 바뀌기 전 기록(이윤·예비비가 더해진 금액)은 따로 표시한다 */}
                      {h.basis !== 2 && <span className="ml-2 text-[10px] text-gray-400 border border-gray-200 rounded px-1">예전 기준</span>}
                    </button>
                  ))}
                </div>

                {selectedIdx !== null && (() => {
                  const sel = history[selectedIdx];
                  const diffTotal = output.totalWithVat - withVat(sel.total);
                  const selPP = perPyeongWithVat(sel.total, sel.area);
                  const diffPP = perPyeong - selPP;

                  // Build process comparison
                  const currentMap = new Map(output.processes.map(p => [p.id, { name: p.name, amount: p.amount }]));
                  const selMap = new Map(sel.processes.map(p => [p.id, { name: p.name, amount: p.amount }]));
                  const allIds = new Set([...currentMap.keys(), ...selMap.keys()]);
                  const diffs: { name: string; current: number; prev: number; diff: number }[] = [];
                  allIds.forEach(id => {
                    const cur = currentMap.get(id);
                    const prev = selMap.get(id);
                    const curAmt = cur?.amount || 0;
                    const prevAmt = prev?.amount || 0;
                    if (curAmt !== prevAmt) {
                      diffs.push({ name: cur?.name || prev?.name || id, current: curAmt, prev: prevAmt, diff: curAmt - prevAmt });
                    }
                  });
                  diffs.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
                  const topDiffs = diffs.slice(0, 5);

                  return (
                    <div className="space-y-3 border-t border-gray-100 pt-3">
                      {sel.basis !== 2 && (
                        <p className="text-[11px] text-gray-400 bg-cream rounded-lg px-3 py-2">
                          이 기록은 계산 기준이 바뀌기 전 것이라(이윤·예비비 포함, 예전 단가) 금액과 공정 이름이 지금과 다르게 보일 수 있어요.
                        </p>
                      )}
                      {/* Total comparison */}
                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-cream/50 rounded-xl p-3 text-center">
                          <p className="text-[10px] text-gray-400 mb-1">현재 견적</p>
                          <p className="text-lg font-bold text-brown">{n(cost.total)}만원</p>
                          <p className="text-[10px] text-gray-400">평당 {toMan(perPyeong).toLocaleString()}만</p>
                        </div>
                        <div className="bg-gray-50 rounded-xl p-3 text-center">
                          <p className="text-[10px] text-gray-400 mb-1">이전 견적</p>
                          <p className="text-lg font-bold text-gray-600">{toMan(withVat(sel.total)).toLocaleString()}만원</p>
                          <p className="text-[10px] text-gray-400">평당 {toMan(selPP).toLocaleString()}만</p>
                        </div>
                      </div>

                      {/* Difference */}
                      <div className={`text-center py-2 rounded-xl ${diffTotal > 0 ? 'bg-danger/5' : diffTotal < 0 ? 'bg-safe/5' : 'bg-gray-50'}`}>
                        <span className={`text-sm font-bold ${diffTotal > 0 ? 'text-danger' : diffTotal < 0 ? 'text-safe' : 'text-gray-500'}`}>
                          {diffTotal > 0 ? '+' : ''}{Math.round(diffTotal / 10000).toLocaleString()}만원
                        </span>
                        <span className="text-[10px] text-gray-400 ml-2">
                          (평당 {diffPP > 0 ? '+' : ''}{Math.round(diffPP / 10000).toLocaleString()}만)
                        </span>
                      </div>

                      {/* Top differences by process */}
                      {topDiffs.length > 0 && (
                        <div>
                          <p className="text-[10px] text-gray-400 mb-2">공정별 주요 차이</p>
                          <div className="space-y-1.5">
                            {topDiffs.map(d => (
                              <div key={d.name} className="flex items-center justify-between text-xs">
                                <span className="text-gray-600 truncate w-24">{d.name}</span>
                                <div className="flex items-center gap-2">
                                  <span className="text-gray-400 w-16 text-right">{Math.round(d.prev / 10000).toLocaleString()}만</span>
                                  <span className="text-gray-300">→</span>
                                  <span className="text-brown w-16 text-right">{Math.round(d.current / 10000).toLocaleString()}만</span>
                                  <span className={`w-14 text-right font-medium ${d.diff > 0 ? 'text-danger' : 'text-safe'}`}>
                                    {d.diff > 0 ? '+' : ''}{Math.round(d.diff / 10000).toLocaleString()}만
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </>
            )}
          </div>
        </div>
      )}

      {/* 면책 + 출처 */}
      <div className="bg-cream rounded-2xl p-4 space-y-1.5">
        <p className="text-xs text-gray-500 text-center">
          실제 견적서로 계산한 <strong>참고용 예상 금액</strong>입니다.
        </p>
        <p className="text-xs text-gray-400 text-center leading-relaxed">
          계약 전 견적 기준 · 공사 중 추가 비용 별도.
          현장 상황 · 공사 범위 · 자재 · 업체에 따라 달라집니다.
        </p>
        <p className="text-[11px] text-gray-300 text-center">
          {pricebook.meta.period[0].slice(0, 4)}년 {Number(pricebook.meta.period[0].slice(5, 7))}~{Number(pricebook.meta.period[1].slice(5, 7))}월 견적 기준
        </p>
      </div>
    </div>
  );
}
