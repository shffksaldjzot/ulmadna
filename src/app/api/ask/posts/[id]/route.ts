// ──────────────────────────────────────────────
// 물어보기 — 내 글 삭제
//
// DELETE /api/ask/posts/{글번호}  (로그인 필요, 본인 글만)
//   사용자에게는 삭제, 서버에는 보관된다(src/server/ask/deletion.ts).
//   본인 확인은 세션의 회원 번호로만 한다(브라우저가 보내는 값은 글 번호뿐).
//   200 지움 / 401 비로그인 / 403 남의 글 / 404 없는 글 / 410 내가 이미 지운 글
// 작성일: 2026년 12월 26일
// ──────────────────────────────────────────────
import { NextResponse } from 'next/server';
import { currentUserId, fail } from '@/lib/ask/session';
import { adminOrNull } from '@/lib/ask/server';
import { softDeletePost } from '@/server/ask/deletion';
import { revalidateAsk } from '@/server/ask/revalidateAsk';

export const dynamic = 'force-dynamic';

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const uid = await currentUserId();
  if (!uid) return fail(401, '로그인이 필요해요');
  const { id: raw } = await params;
  const id = /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(id) || id <= 0) return fail(400, '잘못된 요청이에요');
  const sb = adminOrNull();
  if (!sb) return fail(503, '지금은 삭제할 수 없어요');

  const r = await softDeletePost(sb, id, { userId: uid });
  if (r.ok) {
    revalidateAsk();
    return NextResponse.json({ ok: true });
  }
  switch (r.code) {
    case 'not_found':
      return fail(404, '글을 찾을 수 없어요');
    case 'forbidden':
      return fail(403, '내가 쓴 글만 삭제할 수 있어요');
    case 'already':
      return fail(410, '이미 삭제했어요');
    case 'not_ready':
      return fail(503, '지금은 삭제할 수 없어요');
    default:
      return fail(500, '삭제하지 못했어요');
  }
}
