// ──────────────────────────────────────────────
// 물어보기 — 답변 알림 받기 칸을 보여 줄지 (질문 쓰기 화면이 부른다)
//
// GET /api/ask/notify → { available, accountPhone }
//   available    : 스위치(ASK_NOTIFY_ENABLED=1)가 켜져 있고 표(ask_notify_subs)가 있으면 true.
//                  false 면 화면에 "답변 알림 받기" 칸 자체가 안 나온다.
//   accountPhone : 카카오 동의로 받은 번호가 있으면 가린 모양("010-****-5678"), 없으면 null.
//                  번호 전체는 브라우저로 보내지 않는다(쓸 때는 useAccount:true 로 서버가 채움).
// 작성일: 2026년 12월 22일
// ──────────────────────────────────────────────
import { NextResponse } from 'next/server';
import { currentUserId } from '@/lib/ask/session';
import { adminOrNull } from '@/lib/ask/server';
import { maskPhone } from '@/lib/ask/phone';
import { notifySwitchOn } from '@/server/notify/alimtalk';
import { supabaseNotifyStore } from '@/server/notify/askNotify';

export const dynamic = 'force-dynamic';

export async function GET() {
  const headers = { 'Cache-Control': 'private, no-store' };
  const sb = adminOrNull();
  if (!sb || !notifySwitchOn()) return NextResponse.json({ available: false, accountPhone: null }, { headers });
  const store = supabaseNotifyStore(sb);
  if (!(await store.ready())) return NextResponse.json({ available: false, accountPhone: null }, { headers });
  const uid = await currentUserId();
  const phone = uid ? await store.getAccountPhone(uid) : null;
  return NextResponse.json({ available: true, accountPhone: phone ? maskPhone(phone) : null }, { headers });
}
