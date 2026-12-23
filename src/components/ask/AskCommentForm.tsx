// ──────────────────────────────────────────────
// 물어보기 상세 — "이어서 물어보기" 입력줄 (시안 post.html .write)
//
// 로그인 안 했으면: 누르는 순간 카카오 로그인 화면으로(돌아올 곳=이 질문).
// 닉네임이 없으면: 닉네임 정하는 화면으로.
// 보내면 화면을 새로 받아(router.refresh) 내 댓글이 바로 보이게 한다.
// 작성일: 2026년 10월 03일
// ──────────────────────────────────────────────
'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { showAskToast } from './AskToast';
import { LIMITS } from '@/lib/ask/constants';
import { trackBh } from '@/lib/behavior';

/**
 * isAuthor: 질문 쓴 사람이면 "이어서 물어보기", 다른 사람이면 "댓글 달기"(2026-10-30 형아: 질문자끼리 소통하는 게시판이니 댓글 느낌으로)
 */
export default function AskCommentForm({ postId, isAuthor = false }: { postId: number; isAuthor?: boolean }) {
  const label = isAuthor ? '이어서 물어보기' : '댓글 달기';
  const { status } = useSession();
  const router = useRouter();
  const pathname = usePathname() ?? '/ask';
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  // 오늘 더 쓸 수 있는 댓글 수(회원당 하루 3개 합계, 글당 아님) — 로그인했을 때만 불러 작게 보여 준다
  const [left, setLeft] = useState<number | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (status !== 'authenticated') return;
    let alive = true;
    fetch('/api/ask/quota', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { commentLeft?: number } | null) => alive && typeof d?.commentLeft === 'number' && setLeft(d.commentLeft))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [status, postId, reload]);

  /** 로그인 화면으로(돌아올 곳 = 지금 질문) */
  function goLogin() {
    window.location.href = `/login?callbackUrl=${encodeURIComponent(window.location.pathname)}`;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (status !== 'authenticated') return goLogin();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      const r = await fetch('/api/ask/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId, body }),
      });
      const d = (await r.json().catch(() => ({}))) as { error?: string; needNickname?: boolean };
      if (d.needNickname) {
        window.location.href = `/ask/nickname?next=${encodeURIComponent(window.location.pathname)}`;
        return;
      }
      if (!r.ok) throw new Error(d.error || '댓글을 올리지 못했어요');
      setText('');
      trackBh('ask_comment', { place: isAuthor ? 'author' : 'member' }); // 댓글 올림(글자는 안 보냄, 2026-12-23)
      setReload((n) => n + 1); // 남은 댓글 수 다시 받기
      showAskToast(isAuthor ? '올렸어요 · AI가 이어서 답해요' : '댓글 올렸어요');
      router.refresh();
    } catch (err) {
      showAskToast(err instanceof Error ? err.message : '댓글을 올리지 못했어요');
    } finally {
      setBusy(false);
    }
  }

  // 로그인 안 한 사람: 입력칸 대신 한 줄 + 로그인 링크(회원이면 누구나 — 질문자가 아니어도 — 댓글을 쓸 수 있다)
  if (status === 'unauthenticated') {
    return (
      <p className="write-login">
        로그인하면 댓글을 쓸 수 있어요 · <a href={`/login?callbackUrl=${encodeURIComponent(pathname)}`}>로그인</a>
      </p>
    );
  }

  return (
    <>
    <form className="write" onSubmit={onSubmit} data-clarity-mask="true">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={LIMITS.commentMax}
        placeholder={status === 'authenticated' ? label : `${label} · 로그인 필요`}
        aria-label={label}
      />
      <button type="submit" disabled={busy || left === 0}>
        {status === 'authenticated' ? '보내기' : '로그인'}
      </button>
    </form>
    {status === 'authenticated' && left != null && (
      <p className="write-note">{left > 0 ? `오늘 댓글 ${left}개 더 쓸 수 있어요` : '오늘 댓글을 다 썼어요 · 자정(00:00)에 다시 열려요'}</p>
    )}
    </>
  );
}
