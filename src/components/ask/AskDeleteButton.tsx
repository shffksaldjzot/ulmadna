// ──────────────────────────────────────────────
// 물어보기 — 내 글 삭제(휴지통 단추 + 화면 안 확인 상자)
//
// 글 화면과 "내 질문" 목록이 같이 쓴다. 단추를 보이는 것은 편의일 뿐이고
// 본인 글인지는 서버(DELETE /api/ask/posts/{번호})가 세션으로 다시 확인한다.
// 확인 상자는 <dialog> 라 Esc 로 닫히고, 열린 동안 뒤 화면은 눌리지 않는다.
// 작성일: 2026년 12월 26일
// ──────────────────────────────────────────────
'use client';

import { useRef, useState } from 'react';
import { showAskToast } from './AskToast';
import { IcTrash } from './icons';
import { removeSaved } from './saved';

export default function AskDeleteButton({ postId, slug, onDeleted }: { postId: number; slug: string; onDeleted: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/ask/posts/${postId}`, { method: 'DELETE' });
      // 410 = 다른 탭 등에서 이미 지움 → 원하던 결과와 같다
      if (!r.ok && r.status !== 410) {
        const d = (await r.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error);
      }
      removeSaved(slug);
      box.current?.close();
      onDeleted();
    } catch (e) {
      box.current?.close();
      setBusy(false);
      showAskToast((e instanceof Error && /[가-힣]/.test(e.message) && e.message) || '삭제하지 못했어요');
    }
  }

  return (
    <>
      <button type="button" className="del" onClick={() => box.current?.showModal()} aria-label="삭제">
        <IcTrash />
      </button>
      <dialog
        ref={box}
        className="ask-confirm"
        aria-label="삭제 확인"
        onClick={(e) => {
          if (e.target === e.currentTarget && !busy) e.currentTarget.close(); // 바깥을 누르면 닫기
        }}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <p>이 글을 삭제할까요?</p>
        <div className="two">
          <button type="button" className="btn o" onClick={() => box.current?.close()} disabled={busy}>
            취소
          </button>
          <button type="button" className="btn p" onClick={remove} disabled={busy}>
            삭제
          </button>
        </div>
      </dialog>
    </>
  );
}
