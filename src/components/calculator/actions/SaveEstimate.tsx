'use client';

// 내 견적 저장하기
// 2026-12-28 수리
//  - 로그인하러 갔다 돌아오면 제목이 살아 있고 저장까지 이어진다. 지금 조건을 돌아올 주소에 담아 보내므로,
//    공유받은 견적을 저장하려던 사람도 그 견적으로 돌아온다(전에는 내 예전 견적이 열렸다).
//  - 저장이 끝나면 단추가 "내 견적서"로 가는 길이 된다(휴대폰 상단바에는 그 메뉴가 없다). 고치거나 제목을 바꾸면 다시 저장 단추.
//  - 10개가 차면 무엇이 지워지는지 먼저 물어본다(lib/saveEstimate.ts).

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { trackBh } from '@/lib/behavior';
import type { EstimateInput as CalculatorInput, EstimateOutput as CalculatorOutput } from '@/lib/calc-v2/types';
import { postEstimate, putPendingSave, takePendingSave } from '@/lib/saveEstimate';
import { encodeToUrl } from '@/lib/url-params';
import Toast, { showToast } from '@/components/v1/Toast';
import CalcIcon from '../icons';

interface SaveEstimateProps {
  input: CalculatorInput;
  output: CalculatorOutput;
  title?: string;
  /** 제목이 비어 alert가 뜬 직후 호출 — 부모가 title input으로 focus 이동시키는 용도 */
  onTitleRequired?: () => void;
  /** 로그인하고 돌아왔을 때 적어 두었던 제목을 되돌려 놓는다 */
  onTitleRestored?: (title: string) => void;
}

/** 지금 조건을 담은 글자(?a=34&h=…) — 공유 주소와 같은 모양 */
const queryOf = (input: CalculatorInput) => new URL(encodeToUrl(input)).search;

export default function SaveEstimate({ input, output, title = '', onTitleRequired, onTitleRestored }: SaveEstimateProps) {
  const [loading, setLoading] = useState(false);
  /** 마지막으로 저장한 것(제목 + 조건). 지금 것과 같으면 "저장됨" */
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const keyOf = useCallback((t: string) => `${t.trim()}\n${queryOf(input)}`, [input]);

  const save = useCallback(
    async (name: string, resumed = false) => {
      if (busy.current) return; // 연달아 눌러도 한 번만
      busy.current = true;
      setLoading(true);
      const key = keyOf(name);
      const r = await postEstimate({ title: name.trim(), input, output });
      busy.current = false;
      setLoading(false);

      if (r.status === 'saved') {
        setSavedKey(key);
        trackBh('calc_cta_click', { process: 'home', target: 'save_done' }); // 내 견적서 저장 끝(2026-12-23)
        showToast(setToast, '저장했어요');
        if (resumed) boxRef.current?.scrollIntoView({ block: 'center' });
      } else if (r.status === 'login') {
        // 로그인을 그만두고 돌아온 길이면 다시 묻지 않는다(제목만 되돌아와 있다)
        if (resumed || !confirm('로그인이 필요해요. 로그인하면 이어서 저장할게요.')) return;
        const query = queryOf(input);
        putPendingSave(name.trim(), query);
        window.location.href = `/login?callbackUrl=${encodeURIComponent(`/${query}`)}`;
      } else if (r.status === 'failed') {
        alert('저장하지 못했어요. 잠시 뒤 다시 눌러주세요.');
      }
    },
    [input, output, keyOf],
  );

  // 로그인하고 돌아온 길이면 하던 저장을 이어서 한다(처음 그려질 때 한 번)
  const checked = useRef(false);
  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    const pending = takePendingSave(queryOf(input));
    if (!pending) return;
    onTitleRestored?.(pending.title);
    // 한 박자 뒤에 — 되돌린 제목이 먼저 그려지게
    void Promise.resolve().then(() => save(pending.title, true));
  }, [input, onTitleRestored, save]);

  const handleSave = () => {
    if (!title.trim()) {
      alert('견적서 제목을 입력해주세요.');
      // alert는 동기 모달이라 닫힌 직후 실행됨 → 부모가 title input에 focus 이동
      onTitleRequired?.();
      return;
    }
    void save(title);
  };

  const saved = savedKey !== null && savedKey === keyOf(title);
  const cls = 'w-full min-h-[46px] px-4 py-3 rounded-lg text-sm font-medium transition-colors';

  return (
    <div ref={boxRef} className="flex-1 min-w-[140px]">
      {saved ? (
        <Link
          prefetch={false}
          href="/my-estimates"
          className={`${cls} flex items-center justify-center gap-1 bg-cream text-brown border border-brown hover:bg-gold/15`}
        >
          내 견적서
          <CalcIcon name="chev" size={14} />
        </Link>
      ) : (
        <button
          onClick={handleSave}
          // 누른 횟수(GA, 루트 DataTrack 이 보냄). 저장이 실제로 끝난 것은 위 save_done
          data-track="calc_cta_click" data-track-process="home" data-track-target="save"
          disabled={loading}
          className={`${cls} bg-white text-brown border border-brown hover:bg-cream disabled:opacity-50`}
        >
          {loading ? '저장 중...' : '내 견적 저장하기'}
        </button>
      )}
      <Toast message={toast} />
    </div>
  );
}
