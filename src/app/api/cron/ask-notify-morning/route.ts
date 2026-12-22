// ─────────────────────────────────────────────────────────────
// 답변 알림 아침 발송 크론 — /api/cron/ask-notify-morning (2026-12-22)
//
// 한국 시간 21:00~08:00 에 달린 답의 알림은 기록 표(ask_notify_log)에 "held"(보류)로 남아 있다.
// Vercel Cron 이 매일 23:00 UTC(= 한국 08:00, 무료 요금제면 08시대 안 아무 때)에 이 주소를 불러 내보낸다.
// 낮 12시 keepalive 크론도 한 번 더 내보낸다(아침 크론이 빠졌을 때 대비).
// 기능 스위치(ASK_NOTIFY_ENABLED)가 꺼져 있거나 표가 없으면 아무것도 보내지 않는다.
// 인증: keepalive 와 같은 "Authorization: Bearer {CRON_SECRET}".
// ─────────────────────────────────────────────────────────────
import { NextResponse } from 'next/server';
import { adminOrNull } from '@/lib/ask/server';
import { flushHeld, supabaseNotifyStore } from '@/server/notify/askNotify';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return NextResponse.json({ error: 'Server misconfigured' }, { status: 500 });
  if (req.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const sb = adminOrNull();
  const r = await flushHeld(sb ? supabaseNotifyStore(sb) : null);
  if (r.sent + r.dry + r.failed) console.info(`[cron/ask-notify-morning] 보류 알림 처리`, r);
  return NextResponse.json({ ok: true, ...r });
}
