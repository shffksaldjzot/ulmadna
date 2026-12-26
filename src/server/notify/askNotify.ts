// ─────────────────────────────────────────────────────────────
// 물어보기 답변 알림 — 신청 저장 · 한 번만 보내기 · 오래된 번호 지우기 (서버 전용) — 2026년 12월 22일
//
// [흐름]
//   1) 질문 올리기(/api/ask/posts) 때 "답변 알림 받기"를 켰으면 saveSubscription → ask_notify_subs 한 줄
//   2) 집컴 답변기가 답을 저장하고 /api/ask/revalidate 를 부르면(본문 {postId}) → notifyAnswered(postId, 'ai_answer')
//      운영자(ASK_STAFF_USER_IDS)가 남의 질문에 댓글을 달면 → notifyAnswered(postId, 'staff_reply')
//   3) 발송 기록 표(ask_notify_log)에 (질문, 종류) 한 줄을 먼저 "찜"한다. 이미 있으면 보내지 않는다(한 번만).
//   3-1) 2026-12-22: 한국 시간 21:00~08:00 에 답이 달리면 바로 보내지 않고 기록 표에 "held"(보류)로 찜만 한다.
//        아침 크론(/api/cron/ask-notify-morning, 매일 08시대)과 낮 12시 keepalive 크론이 flushHeld 로 내보낸다.
//   4) 알림 뒤 30일이 지나면 번호를 지운다(purgeExpired — 매일 크론). 답이 안 달린 신청도 60일 뒤 지운다.
//
// [표가 없을 때] SQL(20261222_ask_notify.sql)을 아직 안 돌렸으면 모든 함수가 "꺼짐"으로 조용히 끝난다.
// [번호 노출] 번호 전체는 ask_notify_subs.phone 에만 있다. 로그·기록 표·화면엔 뒤 4자리만.
// ─────────────────────────────────────────────────────────────
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { maskPhone, normalizeKrMobile, phoneLast4 } from '@/lib/ask/phone';
import { notifySwitchOn, sendAlimtalk, type AlimtalkEnv, type AlimtalkResult } from './alimtalk';

export type NotifyKind = 'ai_answer' | 'staff_reply';

/** 같은 번호로 30일 동안 신청할 수 있는 질문 수(남의 번호로 알림 폭탄 막기) */
export const PHONE_MAX_PER_30D = 5;
/** 알림을 보낸 뒤 번호를 지우기까지 */
export const KEEP_DAYS_AFTER_NOTIFY = 30;
/** 답이 끝내 안 달린 신청을 지우기까지 */
export const KEEP_DAYS_UNANSWERED = 60;
/** 템플릿 변수 질문제목 최대 길이 */
export const TITLE_VAR_MAX = 30;

const DAY = 24 * 3600 * 1000;

// ── 저장소 창구: 실제는 Supabase, 시험은 메모리 가짜 ──
export interface NotifySub {
  post_id: number;
  user_id: string;
  phone: string;
  phone_last4: string;
  source: 'form' | 'kakao';
  created_at: string;
  notified_at: string | null;
  purge_after: string;
}
export interface NotifyStore {
  /** 표가 있나(없으면 기능 꺼짐) */
  ready(): Promise<boolean>;
  countPhoneSince(phone: string, sinceIso: string): Promise<number>;
  insertSub(sub: NotifySub): Promise<boolean>;
  getSub(postId: number): Promise<NotifySub | null>;
  /** (질문, 종류) 찜하기 — 처음이면 true, 이미 있으면 false. 밤이면 status='held'(보류)로 찜한다 */
  claimLog(postId: number, kind: NotifyKind, last4: string, status?: 'pending' | 'held'): Promise<boolean>;
  /** 보류(held) 중인 기록 — 오래된 것부터 */
  listHeld(limit: number): Promise<{ post_id: number; kind: NotifyKind }[]>;
  /** 보류 한 줄을 내가 가져가기(held → pending). 다른 크론이 먼저 가져갔으면 false — 두 번 보내기 막기 */
  takeHeld(postId: number, kind: NotifyKind): Promise<boolean>;
  finishLog(postId: number, kind: NotifyKind, status: 'sent' | 'dry' | 'failed', reason: string, messageId?: string): Promise<void>;
  markNotified(postId: number, atIso: string, purgeAfterIso: string): Promise<void>;
  getPost(postId: number): Promise<{ id: number; user_id: string; title: string; slug: string; status: string } | null>;
  getAccountPhone(userId: string): Promise<string | null>;
  deleteExpired(nowIso: string): Promise<number>;
  deleteByUser(userId: string): Promise<void>;
}

const isMissing = (err: unknown) => {
  const e = err as { code?: string; message?: string } | null;
  return !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|Could not find the table/i.test(e.message || ''));
};

/** Supabase 로 만든 저장소 */
export function supabaseNotifyStore(sb: SupabaseClient): NotifyStore {
  let readyCache: boolean | null = null;
  return {
    async ready() {
      if (readyCache !== null) return readyCache;
      const { error } = await sb.from('ask_notify_subs').select('post_id', { head: true, count: 'exact' }).limit(1);
      readyCache = !error;
      if (error && !isMissing(error)) console.warn('[ask-notify] 표 확인 실패', error.message);
      return readyCache;
    },
    async countPhoneSince(phone, sinceIso) {
      const { count, error } = await sb.from('ask_notify_subs').select('post_id', { head: true, count: 'exact' }).eq('phone', phone).gte('created_at', sinceIso);
      if (error) throw error;
      return count ?? 0;
    },
    async insertSub(sub) {
      const { error } = await sb.from('ask_notify_subs').upsert(sub, { onConflict: 'post_id' });
      if (error) {
        console.warn('[ask-notify] 신청 저장 실패', error.message);
        return false;
      }
      return true;
    },
    async getSub(postId) {
      const { data, error } = await sb.from('ask_notify_subs').select('*').eq('post_id', postId).maybeSingle();
      if (error) {
        if (!isMissing(error)) console.warn('[ask-notify] 신청 읽기 실패', error.message);
        return null;
      }
      return (data as NotifySub | null) ?? null;
    },
    async claimLog(postId, kind, last4, status = 'pending') {
      const { error } = await sb.from('ask_notify_log').insert({ post_id: postId, kind, status, phone_last4: last4 });
      if (!error) return true;
      if (error.code !== '23505') console.warn('[ask-notify] 기록 찜 실패', error.message);
      return false; // 이미 있음(23505) 또는 표 없음 → 보내지 않는다
    },
    async listHeld(limit) {
      const { data, error } = await sb.from('ask_notify_log').select('post_id,kind').eq('status', 'held').order('created_at', { ascending: true }).limit(limit);
      if (error) {
        if (!isMissing(error)) console.warn('[ask-notify] 보류 읽기 실패', error.message);
        return [];
      }
      return (data ?? []) as { post_id: number; kind: NotifyKind }[];
    },
    async takeHeld(postId, kind) {
      const { data, error } = await sb
        .from('ask_notify_log')
        .update({ status: 'pending', updated_at: new Date().toISOString() })
        .eq('post_id', postId)
        .eq('kind', kind)
        .eq('status', 'held')
        .select('post_id');
      if (error) return false;
      return (data ?? []).length > 0;
    },
    async finishLog(postId, kind, status, reason, messageId) {
      await sb
        .from('ask_notify_log')
        .update({ status, reason, message_id: messageId ?? null, updated_at: new Date().toISOString() })
        .eq('post_id', postId)
        .eq('kind', kind);
    },
    async markNotified(postId, atIso, purgeAfterIso) {
      await sb.from('ask_notify_subs').update({ notified_at: atIso, purge_after: purgeAfterIso }).eq('post_id', postId);
    },
    async getPost(postId) {
      // 삭제된 글은 없는 글로 본다 — 밤에 보류한 알림도 아침에 안 나간다(2026-12-26). '*'는 삭제 칸이 없는 DB 에서도 읽히게
      const { data } = await sb.from('ask_posts').select('*').eq('id', postId).maybeSingle();
      const post = data as { id: number; user_id: string; title: string; slug: string; status: string; deleted_at?: string | null } | null;
      return post && !post.deleted_at ? post : null;
    },
    async getAccountPhone(userId) {
      const { data, error } = await sb.from('ask_account_phones').select('phone').eq('user_id', userId).maybeSingle();
      if (error || !data) return null;
      return normalizeKrMobile((data as { phone: string }).phone);
    },
    async deleteExpired(nowIso) {
      const { data, error } = await sb.from('ask_notify_subs').delete().lt('purge_after', nowIso).select('post_id');
      if (error) {
        if (!isMissing(error)) console.warn('[ask-notify] 번호 지우기 실패', error.message);
        return 0;
      }
      return (data ?? []).length;
    },
    async deleteByUser(userId) {
      await sb.from('ask_notify_subs').delete().eq('user_id', userId);
      await sb.from('ask_account_phones').delete().eq('user_id', userId);
    },
  };
}

// ─────────────────────────────────────────────────────────────
// 1) 질문 올리기 때: 입력 검사 + 신청 저장
// ─────────────────────────────────────────────────────────────

/** 화면이 보내는 알림 신청 값 */
export interface NotifyRequest {
  on: boolean;
  phone?: string; // 직접 적은 번호
  useAccount?: boolean; // 계정(카카오)에 있는 번호를 쓰겠다
}

/** 들어온 값 다듬기 — 신청 안 했으면 null */
export function parseNotifyRequest(raw: unknown): NotifyRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.on !== true) return null;
  return { on: true, phone: typeof r.phone === 'string' ? r.phone : undefined, useAccount: r.useAccount === true };
}

export type PrepareResult =
  | { ok: true; phone: string; source: 'form' | 'kakao' }
  | { ok: false; off: true } // 기능 꺼짐(스위치·표) — 질문은 그대로 올린다
  | { ok: false; off?: false; status: number; message: string };

/** 질문 저장 "전"에 부른다 — 번호 확정·형식·과다 사용 검사 */
export async function prepareSubscription(store: NotifyStore | null, userId: string, req: NotifyRequest, env: AlimtalkEnv = process.env as AlimtalkEnv, now = new Date()): Promise<PrepareResult> {
  if (!store || !notifySwitchOn(env) || !(await store.ready())) return { ok: false, off: true };
  let phone: string | null = null;
  let source: 'form' | 'kakao' = 'form';
  if (req.phone && req.phone.replace(/\D/g, '').length > 0) {
    phone = normalizeKrMobile(req.phone);
    if (!phone) return { ok: false, status: 400, message: '휴대폰 번호를 확인해 주세요' };
  } else if (req.useAccount) {
    phone = await store.getAccountPhone(userId);
    source = 'kakao';
  }
  if (!phone) return { ok: false, status: 400, message: '알림 받을 휴대폰 번호를 적어 주세요' };
  try {
    const used = await store.countPhoneSince(phone, new Date(now.getTime() - 30 * DAY).toISOString());
    if (used >= PHONE_MAX_PER_30D) return { ok: false, status: 429, message: '이 번호로는 알림을 더 신청할 수 없어요' };
  } catch {
    return { ok: false, off: true };
  }
  return { ok: true, phone, source };
}

/** 질문 저장 "뒤"에 부른다 — 실패해도 질문은 이미 올라가 있다 */
export async function saveSubscription(store: NotifyStore, postId: number, userId: string, phone: string, source: 'form' | 'kakao', now = new Date()): Promise<boolean> {
  return store.insertSub({
    post_id: postId,
    user_id: userId,
    phone,
    phone_last4: phoneLast4(phone),
    source,
    created_at: now.toISOString(),
    notified_at: null,
    purge_after: new Date(now.getTime() + KEEP_DAYS_UNANSWERED * DAY).toISOString(),
  });
}

// ─────────────────────────────────────────────────────────────
// 2) 답변이 달렸을 때: 한 번만 보내기
// ─────────────────────────────────────────────────────────────

/** 템플릿 변수 — 제목은 줄바꿈 없애고 30자로 자른다 */
export function templateVariables(post: { id: number; title: string }, variant: string | undefined): Record<string, string> {
  const flat = post.title.replace(/\s+/g, ' ').trim();
  const title = flat.length > TITLE_VAR_MAX ? `${flat.slice(0, TITLE_VAR_MAX - 1)}…` : flat;
  const vars: Record<string, string> = { '#{질문제목}': title || '질문' };
  // 안 A: 단추 주소에 글 번호 변수(https://ulmadna.com/ask/#{글번호}) / 안 B: 고정 주소라 변수 없음
  if ((variant || 'A').toUpperCase() !== 'B') vars['#{글번호}'] = String(post.id);
  return vars;
}

export type NotifyOutcome = 'off' | 'no_sub' | 'not_answered' | 'not_owner' | 'duplicate' | 'held' | 'sent' | 'dry' | 'failed';

/** 밤에 안 보내는 시간 — 한국 시간 21:00 이상 또는 08:00 미만 */
export const QUIET_FROM_HOUR = 21;
export const QUIET_UNTIL_HOUR = 8;

/** 지금이 한국 시간으로 밤(21:00~08:00)인가 — 한국은 서머타임이 없어 UTC+9 고정 */
export function isQuietHours(now: Date): boolean {
  const h = (now.getUTCHours() + 9) % 24;
  return h >= QUIET_FROM_HOUR || h < QUIET_UNTIL_HOUR;
}

type SendDeps = { env?: AlimtalkEnv; send?: typeof sendAlimtalk; now?: Date };

/** 찜(pending)이 끝난 한 건을 실제로 보내고 기록을 마무리한다 */
async function deliver(
  store: NotifyStore,
  sub: NotifySub,
  post: { id: number; title: string },
  kind: NotifyKind,
  env: AlimtalkEnv,
  send: typeof sendAlimtalk,
  now: Date,
): Promise<'sent' | 'dry' | 'failed'> {
  let r: AlimtalkResult;
  try {
    r = await send({ to: sub.phone, variables: templateVariables(post, (env as Record<string, string | undefined>).SOLAPI_TEMPLATE_ASK_VARIANT) }, { env });
  } catch {
    r = { ok: false, reason: 'network_error' };
  }
  const dry = r.reason === 'switch_off' || r.reason === 'not_configured' || r.reason === 'only_phones';
  const status = r.ok ? 'sent' : dry ? 'dry' : 'failed';
  await store.finishLog(post.id, kind, status, r.reason + (r.status ? `:${r.status}` : ''), r.messageId);
  // 보냈든 안전 모드였든 "알릴 때가 지났다" — 30일 뒤 번호를 지우게 기한을 당긴다
  await store.markNotified(post.id, now.toISOString(), new Date(now.getTime() + KEEP_DAYS_AFTER_NOTIFY * DAY).toISOString());
  console.info(`[ask-notify] 글 ${post.id} ${kind} → ${status}(${r.reason}) ${maskPhone(sub.phone)}`);
  return status;
}

/**
 * 질문 하나에 대해 알림을 (한 번만) 보낸다. 예외를 던지지 않는다.
 * 한국 시간 밤(21:00~08:00)이면 보내지 않고 "held"(보류)로 찜만 한다 → flushHeld 가 아침에 보낸다.
 * send 는 시험에서 가짜로 바꿔 끼울 수 있다.
 */
export async function notifyAnswered(store: NotifyStore | null, postId: number, kind: NotifyKind, deps: SendDeps = {}): Promise<NotifyOutcome> {
  const env = deps.env ?? (process.env as AlimtalkEnv);
  const send = deps.send ?? sendAlimtalk;
  const now = deps.now ?? new Date();
  try {
    if (!store || !Number.isSafeInteger(postId) || postId <= 0) return 'off';
    if (!(await store.ready())) return 'off';
    const sub = await store.getSub(postId); // 신청이 없는 글이 대부분 — 가장 먼저 거른다
    if (!sub) return 'no_sub';
    const post = await store.getPost(postId);
    if (!post || post.user_id !== sub.user_id) return 'not_owner';
    if (kind === 'ai_answer' && post.status !== 'answered') return 'not_answered';

    if (isQuietHours(now)) {
      if (!(await store.claimLog(postId, kind, sub.phone_last4, 'held'))) return 'duplicate';
      console.info(`[ask-notify] 글 ${postId} ${kind} → held(밤이라 아침에) ${maskPhone(sub.phone)}`);
      return 'held';
    }
    if (!(await store.claimLog(postId, kind, sub.phone_last4))) return 'duplicate';
    return await deliver(store, sub, post, kind, env, send, now);
  } catch (e) {
    console.warn('[ask-notify] 알림 처리 오류', e instanceof Error ? e.message : String(e));
    return 'failed';
  }
}

/** 한 번 돌 때 내보낼 보류 건수 상한(크론 함수 시간 안에 끝나게) */
export const FLUSH_MAX = 50;

/**
 * 밤에 보류해 둔 알림을 내보낸다(아침 크론·낮 크론). 아직 밤이면 아무것도 안 한다. 예외를 던지지 않는다.
 * 보류 중에 글이 지워졌거나 신청이 지워졌으면(탈퇴 등) 보내지 않고 failed(gone)로 닫는다.
 */
export async function flushHeld(store: NotifyStore | null, deps: SendDeps = {}): Promise<{ sent: number; dry: number; failed: number; skipped: number }> {
  const env = deps.env ?? (process.env as AlimtalkEnv);
  const send = deps.send ?? sendAlimtalk;
  const now = deps.now ?? new Date();
  const out = { sent: 0, dry: 0, failed: 0, skipped: 0 };
  try {
    if (!store || isQuietHours(now) || !(await store.ready())) return out;
    const held = await store.listHeld(FLUSH_MAX);
    for (const h of held) {
      if (!(await store.takeHeld(h.post_id, h.kind))) {
        out.skipped++; // 다른 크론이 먼저 가져감
        continue;
      }
      const sub = await store.getSub(h.post_id);
      const post = await store.getPost(h.post_id);
      if (!sub || !post || post.user_id !== sub.user_id) {
        await store.finishLog(h.post_id, h.kind, 'failed', 'gone');
        out.failed++;
        continue;
      }
      out[await deliver(store, sub, post, h.kind, env, send, now)]++;
    }
  } catch (e) {
    console.warn('[ask-notify] 보류 내보내기 오류', e instanceof Error ? e.message : String(e));
  }
  return out;
}

/** 운영자 회원 번호 목록(ASK_STAFF_USER_IDS, 쉼표) */
export function isStaff(userId: string, env: Record<string, string | undefined> = process.env): boolean {
  return (env.ASK_STAFF_USER_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .includes(userId);
}

// ─────────────────────────────────────────────────────────────
// 3) 오래된 번호 지우기(매일 크론) · 탈퇴 때 지우기
// ─────────────────────────────────────────────────────────────
export async function purgeExpired(store: NotifyStore | null, now = new Date()): Promise<number> {
  try {
    if (!store || !(await store.ready())) return 0;
    return await store.deleteExpired(now.toISOString());
  } catch {
    return 0;
  }
}

export async function forgetUser(store: NotifyStore | null, userId: string): Promise<void> {
  try {
    if (!store || !(await store.ready())) return;
    await store.deleteByUser(userId);
  } catch {
    /* 탈퇴 자체는 막지 않는다 */
  }
}

// ─────────────────────────────────────────────────────────────
// 4) (추가 안 · 기본 꺼짐) 카카오 로그인 때 동의받은 번호를 기억 — "답변 알림 받기" 기본값용
//    켜는 조건: 카카오 콘솔에서 전화번호 동의 항목 승인·설정 + Vercel ASK_KAKAO_PHONE=1 + 처리방침 개정.
//    카카오 사용자 정보의 kakao_account.phone_number("+82 10-1234-5678")를 숫자로 바꿔 ask_account_phones 에 둔다.
//    로그인을 늦추지 않게 1.5초까지만 기다린다. 동의 안 했으면(번호 없음) 아무것도 안 한다.
// ─────────────────────────────────────────────────────────────
export function kakaoPhoneFromProfile(profile: unknown): string | null {
  const acc = (profile as { kakao_account?: { phone_number?: unknown } } | null | undefined)?.kakao_account;
  return normalizeKrMobile(typeof acc?.phone_number === 'string' ? acc.phone_number : '');
}

export async function rememberKakaoPhone(sb: SupabaseClient | null, userId: string, profile: unknown, env: Record<string, string | undefined> = process.env): Promise<void> {
  if ((env.ASK_KAKAO_PHONE || '').trim() !== '1' || !sb) return;
  const phone = kakaoPhoneFromProfile(profile);
  if (!phone) return;
  const job = Promise.resolve(sb.from('ask_account_phones').upsert({ user_id: userId, phone, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })).then(
    () => undefined,
    () => undefined,
  );
  await Promise.race([job, new Promise<void>((r) => setTimeout(r, 1500))]);
}
