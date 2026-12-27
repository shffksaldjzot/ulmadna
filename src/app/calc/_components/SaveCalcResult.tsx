// ──────────────────────────────────────────────
// 공유받은 계산 결과 화면의 "저장" 단추를 진짜로 저장되게 하는 감싸개 (도배·바닥재)
//
// 예전 결함: 단추(ResultActions.tsx의 ResultFab)가 "저장했어요"만 띄우고 아무 데도 저장하지 않았다.
// 고친 방법: 홈 계산기와 같은 자리(POST /api/estimates → saved_estimates 표, 로그인 필요)에 저장하고
//   "저장된 견적"(/my-estimates)에서 다시 연다. ResultFab 파일은 그대로 두고, 이 감싸개가
//   FabSaveContext로 저장 단추의 동작만 바꿔 끼운다.
//
//   · 저장하는 것: 계산 조건(주소의 d 값 그대로) + 저장 당시 금액. 다시 열면 같은 결과 화면이 뜬다.
//   · 로그인 전이면 로그인 화면으로 보내고, 돌아오면 누르려던 저장을 이어서 한다.
//   · 이미 저장한 결과면 "저장됨"으로 보이고, 다시 누르면 저장을 지운다.
//
// 작성일: 2026년 12월 27일
// ──────────────────────────────────────────────

'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { FabSaveContext } from '@/components/v1/Fab';
import { IconChevronRight } from '@/components/v1/icons';
import Toast, { showToast } from '@/components/v1/Toast';
import { trackBh } from '@/lib/behavior';
import { isSavedCalcInput, type SavedCalcInput, type SavedCalcProcess } from '@/lib/v1/savedCalc';

/** 로그인하고 돌아왔을 때 이어서 저장할 결과의 d 값을 잠깐 적어 두는 자리(이 탭에서만) */
const PENDING_KEY = 'calc:save-after-login';

interface SaveCalcResultProps {
  process: SavedCalcProcess;
  /** 주소의 d 값(계산 조건) */
  d: string;
  /** 목록에 보일 이름. 예: "도배 34평 · 실크" */
  title: string;
  /** 조건 요약 한 줄 */
  summary: string;
  /** 저장 당시 금액(원) */
  cost: { min: number; mid: number; max: number };
  /** 공급 평형. 실측이면 없음 */
  pyeong?: number;
  children: ReactNode;
}

export default function SaveCalcResult({ process, d, title, summary, cost, pyeong, children }: SaveCalcResultProps) {
  const { status } = useSession();
  const router = useRouter();
  // 저장된 줄의 번호. 있으면 "저장됨"
  const [savedId, setSavedId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // 처리 중에 또 눌러도 한 번만
  const busy = useRef(false);

  /** 로그인 화면으로 보낸다 — 돌아오면 저장을 이어서 한다 */
  const goLogin = useCallback(() => {
    try {
      sessionStorage.setItem(PENDING_KEY, d);
    } catch {
      /* 저장소를 못 쓰면 돌아와서 한 번 더 누르면 된다 */
    }
    router.push(`/login?callbackUrl=${encodeURIComponent(`/calc/${process}/result?d=${d}`)}`);
  }, [d, process, router]);

  const save = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const input: SavedCalcInput = {
        calc: process,
        d,
        summary,
        min: cost.min,
        max: cost.max,
        // 홈 견적과 같은 칸 — 이 표를 읽는 다른 화면이 놀라지 않게 채워 둔다
        basic: { area: pyeong ?? 0, housingType: '' },
      };
      const output = { total: cost.mid, perPyeong: pyeong ? Math.round(cost.mid / pyeong) : 0 };
      const res = await fetch('/api/estimates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, input, output }),
      });
      if (res.status === 401) {
        goLogin();
        return;
      }
      const row = res.ok ? await res.json().catch(() => null) : null;
      if (!row?.id) {
        showToast(setToast, '저장하지 못했어요');
        return;
      }
      setSavedId(String(row.id));
      trackBh('calc_cta_click', { process, place: 'calc_result', target: 'save_done' });
      showToast(setToast, '저장했어요');
    } catch {
      showToast(setToast, '저장하지 못했어요');
    } finally {
      busy.current = false;
    }
  }, [process, d, title, summary, cost.min, cost.mid, cost.max, pyeong, goLogin]);

  const remove = useCallback(async (id: string) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const res = await fetch(`/api/estimates?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(String(res.status));
      setSavedId(null);
      showToast(setToast, '저장을 취소했어요');
    } catch {
      showToast(setToast, '취소하지 못했어요');
    } finally {
      busy.current = false;
    }
  }, []);

  // 로그인한 사람이면 이미 저장한 결과인지 확인하고, 로그인하러 갔다 온 길이면 저장을 이어서 한다
  const checked = useRef(false);
  useEffect(() => {
    if (status !== 'authenticated' || checked.current) return;
    checked.current = true;
    void (async () => {
      let pending = false;
      try {
        pending = sessionStorage.getItem(PENDING_KEY) === d;
        sessionStorage.removeItem(PENDING_KEY);
      } catch {
        /* 무시 */
      }
      const rows: unknown = await fetch('/api/estimates')
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []);
      const same = Array.isArray(rows)
        ? rows.find((r) => isSavedCalcInput(r?.input) && r.input.calc === process && r.input.d === d)
        : undefined;
      if (same) setSavedId(String(same.id));
      else if (pending) await save();
    })();
  }, [status, d, process, save]);

  const onSave = () => {
    if (savedId) {
      void remove(savedId);
      return;
    }
    trackBh('calc_cta_click', { process, place: 'calc_result', target: 'save' });
    if (status === 'unauthenticated') goLogin();
    else void save();
  };

  return (
    <FabSaveContext.Provider value={{ saved: savedId !== null, onSave }}>
      <div className="flex flex-col items-end gap-2">
        {/* 휴대폰 상단바에는 "내 견적서"가 없어서, 저장하면 여는 길을 바로 옆에 둔다 */}
        {savedId && (
          <Link
            href="/my-estimates"
            className="h-12 pl-[18px] pr-3 rounded-full border border-gold bg-white text-brown flex items-center gap-1 text-[16px] font-semibold shadow-md"
          >
            내 견적서
            <IconChevronRight />
          </Link>
        )}
        {children}
      </div>
      <Toast message={toast} />
    </FabSaveContext.Provider>
  );
}
