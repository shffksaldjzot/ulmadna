'use client';
// ──────────────────────────────────────────────
// 관리자 · 물어보기 글 삭제 관련 단추 — 2026년 12월 26일
//
//   [삭제]·[완전 삭제]는 누르면 그 자리에서 한 번 더 묻는다. 완전 삭제만 빨간색이고 되돌릴 수 없다고 적는다.
//   실패하면 서버가 준 이유를 단추 옆에 보여 준다.
// ──────────────────────────────────────────────
import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Action = 'delete' | 'restore' | 'purge' | 'lock-photos';
const LABEL: Record<Action, string> = { delete: '삭제', restore: '복구', purge: '완전 삭제', 'lock-photos': '사진 잠그기' };
const ASK: Partial<Record<Action, string>> = { delete: '삭제할까요?', purge: '되돌릴 수 없어요. 지울까요?' };

const BTN = 'px-2.5 py-1 rounded-md text-xs border whitespace-nowrap disabled:opacity-50';
const PLAIN = 'border-gray-200 text-gray-600 hover:bg-gray-50 hover:border-gray-300 hover:text-gray-900';
const RED = 'border-red-200 text-red-700 hover:bg-red-50';

export default function AskDeleteActions({ id, actions }: { id: number; actions: Action[] }) {
  const router = useRouter();
  const [asking, setAsking] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function run(action: Action) {
    setBusy(true);
    setErr('');
    try {
      const res = await fetch('/api/admin/ask-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action, ...(action === 'purge' ? { confirm: id } : {}) }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error);
      router.refresh();
    } catch (e) {
      setErr((e instanceof Error && e.message) || '실패했어요');
    } finally {
      setBusy(false);
      setAsking(null);
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      {asking ? (
        <>
          <span className="text-xs text-gray-600 whitespace-nowrap">{ASK[asking]}</span>
          <button type="button" className={`${BTN} ${PLAIN}`} onClick={() => setAsking(null)} disabled={busy}>
            취소
          </button>
          <button type="button" className={`${BTN} ${RED}`} onClick={() => run(asking)} disabled={busy}>
            {LABEL[asking]}
          </button>
        </>
      ) : (
        actions.map((a) => (
          <button key={a} type="button" className={`${BTN} ${a === 'purge' ? RED : PLAIN}`} onClick={() => (ASK[a] ? setAsking(a) : run(a))} disabled={busy}>
            {LABEL[a]}
          </button>
        ))
      )}
      {err && (
        <span role="alert" className="text-xs text-red-700 whitespace-nowrap">
          {err}
        </span>
      )}
    </div>
  );
}
