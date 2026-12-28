'use client';

// 저장된 견적 목록 페이지.
//
// 2026-09-15 디자인 통일 작업: 페이지 전용 반투명(bg-white/80 backdrop-blur) 헤더를
// 없애고 공용 틀(SiteHeader·Container·SiteFooter)로 교체. "← 뒤로" 버튼은 공용 헤더의
// 로고/메뉴가 대신하므로 뺐고, 제목은 본문 안 t-page 제목으로 옮겼다.
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import Container from '@/components/layout/Container';
import { STORAGE_KEY } from '@/hooks/useCalculator';
// 도배·바닥재 계산 결과도 같은 목록에 담긴다(2026-12-27)
import { isSavedCalcInput, savedCalcHref } from '@/lib/v1/savedCalc';
import { formatManRange } from '@/lib/v1/money';
import { perPyeongWithVat, toMan, withVat } from '@/lib/calc-v2/vat';

interface SavedEstimate {
  id: string;
  title: string;
  input: {
    basic: {
      area: number;
      /** 예전 저장분에만 있다(지금은 쓰지 않는다) */
      grade?: string;
      housingType: string;
    };
    // 예전 저장분은 processes(공정 21개), 새 저장분은 groups(묶음 16개)를 갖는다
    processes?: unknown[];
    groups?: unknown[];
  };
  output: {
    /** 홈 견적은 언제 저장했든 공급가(부가세 별도)다 — 보여 줄 때만 부가세를 더한다(calc-v2/vat.ts) */
    total: number;
    perPyeong: number;
  };
  created_at: string;
}

const HOUSING_LABELS: Record<string, string> = {
  under10: '10년 미만', ten20: '10년 이상', over20: '10년 이상', // 2026-12-22 두 가지로(예전 10~20년 저장분도 10년 이상)
};

export default function MyEstimatesPage() {
  const router = useRouter();
  const [estimates, setEstimates] = useState<SavedEstimate[]>([]);
  const [loading, setLoading] = useState(true);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    fetchEstimates();
  }, []);

  async function fetchEstimates() {
    try {
      const res = await fetch('/api/estimates');
      if (res.status === 401) {
        setNeedsLogin(true);
        setLoading(false);
        return;
      }
      if (!res.ok) throw new Error('Failed to fetch');
      const data = await res.json();
      setEstimates(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('이 견적을 삭제하시겠습니까?')) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/estimates?id=${id}`, { method: 'DELETE' });
      if (res.ok) {
        setEstimates(prev => prev.filter(e => e.id !== id));
      }
    } catch {
      // ignore
    } finally {
      setDeletingId(null);
    }
  }

  function handleLoad(estimate: SavedEstimate) {
    // 도배·바닥재 계산 결과 — 저장한 조건 그대로 결과 화면을 연다
    if (isSavedCalcInput(estimate.input)) {
      router.push(savedCalcHref(estimate.input));
      return;
    }
    // 저장 당시 구조(예전 v4 또는 새 v5) 그대로 넣어 두면, 홈 계산기가 열 때 새 구조로 바꿔서 읽는다(src/lib/calc-v2/migrate.ts)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(estimate.input));
    router.push('/');
  }

  function formatDate(dateStr: string) {
    const d = new Date(dateStr);
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  }

  return (
    <>
      <SiteHeader />
      <Container as="main">
        {/* data-clarity-mask: 내가 붙인 견적서 제목 등 — 화면 이용 모습 도구(Clarity)에서 가린다 */}
        <div className="max-w-2xl py-8 space-y-4" data-clarity-mask="true">
          <h1 className="t-page text-ink">저장된 견적</h1>

          {/* 로딩 */}
          {loading && (
            <div className="text-center py-16">
              <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="t-body text-ink-2">불러오는 중...</p>
            </div>
          )}

          {/* 로그인 필요 */}
          {needsLogin && (
            <div className="bg-surface rounded-card p-8 border border-line text-center">
              <div className="w-16 h-16 rounded-card bg-bg mx-auto mb-4 flex items-center justify-center">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-accent">
                  <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <h3 className="t-section text-ink mb-2">로그인이 필요해요</h3>
              <p className="t-body text-ink-2 mb-4">견적을 저장하고 관리하려면 로그인해주세요.</p>
              <button
                onClick={() => router.push('/login?callbackUrl=/my-estimates')}
                className="px-6 py-2.5 bg-accent text-white text-sm font-medium rounded-chip hover:opacity-90 transition-opacity"
              >
                로그인하기
              </button>
            </div>
          )}

          {/* 빈 상태 */}
          {!loading && !needsLogin && estimates.length === 0 && (
            <div className="bg-surface rounded-card p-8 border border-line text-center">
              <div className="w-16 h-16 rounded-card bg-bg mx-auto mb-4 flex items-center justify-center">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-accent">
                  <path d="M9 12h6m-3-3v6m-7 4h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <h3 className="t-section text-ink mb-2">아직 저장된 견적이 없어요</h3>
              <p className="t-body text-ink-2 mb-4">견적을 만들고 저장해보세요.</p>
              <button
                onClick={() => router.push('/')}
                className="px-6 py-2.5 bg-accent text-white text-sm font-medium rounded-chip hover:opacity-90 transition-opacity"
              >
                견적 만들기
              </button>
            </div>
          )}

          {/* 견적 카드 목록 */}
          {!loading && !needsLogin && estimates.map(est => (
            <div key={est.id} className="bg-surface rounded-card p-5 border border-line">
              <div className="flex items-start justify-between gap-3 mb-3">
                <div>
                  <h3 className="t-body font-bold text-ink">{est.title}</h3>
                  <p className="t-sub text-ink-2 mt-0.5">
                    {isSavedCalcInput(est.input)
                      ? est.input.summary
                      : `${est.input.basic.area}평 · ${HOUSING_LABELS[est.input.basic.housingType] || ''}`}
                  </p>
                </div>
                {/* 2026-10-29: 날짜 10px·흐린 글자 → 12px·보조 글자색(읽기 쉽게) */}
                <span className="text-[12px] text-ink-2 flex-none">{formatDate(est.created_at)}</span>
              </div>

              <div className="flex items-baseline gap-2 mb-4">
                <span className="text-2xl font-bold text-ink">
                  {isSavedCalcInput(est.input)
                    ? formatManRange(est.input.min, est.input.max)
                    : `${toMan(withVat(est.output.total)).toLocaleString()}만원`}
                </span>
                {!isSavedCalcInput(est.input) && (
                  <span className="t-sub text-ink-2">
                    부가세 포함 · 평당 {toMan(perPyeongWithVat(est.output.total, est.input.basic.area)).toLocaleString()}만원
                  </span>
                )}
              </div>
              {/* 2026-12-22: 계산 기준이 바뀌기 전에 저장한 견적(공정 21개 구조)은 저장 당시 금액을 그대로 보여 주고,
                  불러오면 새 기준으로 다시 계산된다는 것을 알려 준다 */}
              {Array.isArray(est.input.processes) && (
                <p className="t-sub text-ink-2 -mt-2 mb-4">예전 기준 금액(이윤·예비비 포함) · 불러오면 새 기준으로 다시 계산돼요</p>
              )}

              <div className="flex gap-2">
                <button
                  onClick={() => handleLoad(est)}
                  className="flex-1 py-2 text-xs font-medium text-white bg-accent rounded-chip hover:opacity-90 transition-opacity"
                >
                  불러오기
                </button>
                <button
                  onClick={() => handleDelete(est.id)}
                  disabled={deletingId === est.id}
                  className="px-4 py-2 text-xs font-medium text-ink-2 bg-bg rounded-chip hover:text-danger transition-colors disabled:opacity-50"
                >
                  {deletingId === est.id ? '...' : '삭제'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </Container>
      <SiteFooter />
    </>
  );
}
