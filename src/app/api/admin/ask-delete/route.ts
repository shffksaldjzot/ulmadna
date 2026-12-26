// 관리자: 물어보기 글 보관 삭제·복구·완전 삭제·사진 잠그기 (POST {id, action, confirm?}) — 2026년 12월 26일
//   완전 삭제(purge)는 되돌릴 수 없어서 confirm 에 같은 글 번호가 한 번 더 있어야 한다.
import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { adminOrNull } from '@/lib/ask/server';
import { lockDeletedPhotos, purgePost, restorePost, softDeletePost } from '@/server/ask/deletion';
import { revalidateAsk } from '@/server/ask/revalidateAsk';

export const dynamic = 'force-dynamic';

const FAIL: Record<string, [number, string]> = {
  not_found: [404, '없는 글이에요'],
  already: [409, '이미 삭제된 글이에요'],
  not_deleted: [409, '삭제된 글이 아니에요'],
  not_ready: [503, 'DB 준비 전이에요(SQL 20261226)'],
  photo: [502, '사진을 처리하지 못했어요'],
};

export async function POST(req: Request) {
  if (!isAdminRequest(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { id?: unknown; action?: unknown; confirm?: unknown } | null;
  const id = body?.id;
  if (!body || typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ error: '요청 형식이 달라요' }, { status: 400 });
  }
  const sb = adminOrNull();
  if (!sb) return NextResponse.json({ error: 'DB에 연결하지 못했어요' }, { status: 503 });

  let r: { ok: boolean; code?: string };
  switch (body.action) {
    case 'delete':
      r = await softDeletePost(sb, id, { admin: true });
      break;
    case 'restore':
      r = await restorePost(sb, id);
      break;
    case 'lock-photos':
      r = (await lockDeletedPhotos(sb, id)) ? { ok: true } : { ok: false, code: 'photo' };
      break;
    case 'purge':
      if (body.confirm !== id) return NextResponse.json({ error: '확인 값이 없어요' }, { status: 400 });
      r = await purgePost(sb, id);
      break;
    default:
      return NextResponse.json({ error: '요청 형식이 달라요' }, { status: 400 });
  }
  if (r.ok) {
    revalidateAsk();
    return NextResponse.json({ ok: true });
  }
  const [status, error] = FAIL[r.code ?? ''] ?? [500, '처리하지 못했어요'];
  return NextResponse.json({ error }, { status });
}
