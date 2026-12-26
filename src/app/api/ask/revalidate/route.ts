// ──────────────────────────────────────────────
// 물어보기 — 화면 새로 그리기 요청(집컴 답변기 전용)
//
// POST /api/ask/revalidate   헤더: Authorization: Bearer {CRON_SECRET}
//   집컴이 Supabase에 답을 써 넣은 뒤 이 주소를 부르면, 목록·질문 화면·사이트맵을
//   60초 기다리지 않고 바로 새로 그린다. 비밀값이 맞지 않으면 401.
// 작성일: 2026년 10월 03일
// 2026-12-22: 본문 {postId} 를 읽어, 답변 알림을 신청한 질문이면 알림톡을 한 번 보낸다
//   (집컴 답변기는 이미 답 저장 → status=answered → 이 주소 순서로 부르므로 답변기는 고치지 않는다.
//    신청이 없는 글·이미 보낸 글·기능 꺼짐이면 아무 일도 안 한다. 실패해도 응답은 그대로 ok.)
// ──────────────────────────────────────────────
import { NextResponse } from 'next/server';
import { adminOrNull } from '@/lib/ask/server';
import { lockDeletedPhotos, retryPendingPhotos } from '@/server/ask/deletion';
import { revalidateAsk } from '@/server/ask/revalidateAsk';
import { notifyAnswered, supabaseNotifyStore } from '@/server/notify/askNotify';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  // 비밀값이 서버에 없으면 아무도 못 부르게 막는다(빈 값끼리 맞아떨어지는 사고 방지)
  if (!secret) return NextResponse.json({ error: 'CRON_SECRET 미설정' }, { status: 500 });
  if (req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  revalidateAsk();

  // 답변 알림(질문자가 신청했을 때만, 한 번만)
  let notify: string | undefined;
  try {
    const input = (await req.json().catch(() => null)) as { postId?: unknown } | null;
    const postId = Number(input?.postId);
    if (Number.isSafeInteger(postId) && postId > 0) {
      const sb = adminOrNull();
      // 답변기가 답을 쓰는 사이 지워진 글이면, 방금 올린 가린 사진을 도로 잠근다(2026-12-26)
      if (sb) {
        await lockDeletedPhotos(sb, postId);
        await retryPendingPhotos(sb);
      }
      notify = await notifyAnswered(sb ? supabaseNotifyStore(sb) : null, postId, 'ai_answer');
    }
  } catch {
    /* 알림 실패는 재검증 응답에 영향 없음 */
  }
  return NextResponse.json({ ok: true, at: new Date().toISOString(), ...(notify ? { notify } : {}) });
}
