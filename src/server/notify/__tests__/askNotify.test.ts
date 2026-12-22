// 답변 알림 흐름 — 신청·한 번만 보내기·지우기 시험(메모리 가짜 저장소, 실제 발송 없음) 2026-12-22
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  flushHeld,
  forgetUser,
  isQuietHours,
  isStaff,
  kakaoPhoneFromProfile,
  notifyAnswered,
  parseNotifyRequest,
  prepareSubscription,
  purgeExpired,
  saveSubscription,
  templateVariables,
  PHONE_MAX_PER_30D,
  type NotifyKind,
  type NotifyStore,
  type NotifySub,
} from '../askNotify';
import type { sendAlimtalk } from '../alimtalk';

const ON = { ASK_NOTIFY_ENABLED: '1' };

function memStore(opts: { ready?: boolean; accountPhone?: string | null } = {}) {
  const subs = new Map<number, NotifySub>();
  const logs = new Map<string, { status: string; reason?: string; last4: string }>();
  const posts = new Map<number, { id: number; user_id: string; title: string; slug: string; status: string }>();
  const store: NotifyStore = {
    ready: async () => opts.ready ?? true,
    countPhoneSince: async (phone, since) => [...subs.values()].filter((s) => s.phone === phone && s.created_at >= since).length,
    insertSub: async (s) => {
      subs.set(s.post_id, s);
      return true;
    },
    getSub: async (id) => subs.get(id) ?? null,
    claimLog: async (id, kind, last4, status = 'pending') => {
      const k = `${id}:${kind}`;
      if (logs.has(k)) return false;
      logs.set(k, { status, last4 });
      return true;
    },
    listHeld: async (limit) =>
      [...logs.entries()]
        .filter(([, v]) => v.status === 'held')
        .slice(0, limit)
        .map(([k]) => ({ post_id: Number(k.split(':')[0]), kind: k.split(':')[1] as NotifyKind })),
    takeHeld: async (id, kind) => {
      const v = logs.get(`${id}:${kind}`);
      if (!v || v.status !== 'held') return false;
      logs.set(`${id}:${kind}`, { ...v, status: 'pending' });
      return true;
    },
    finishLog: async (id, kind, status, reason) => {
      logs.set(`${id}:${kind}`, { ...logs.get(`${id}:${kind}`)!, status, reason });
    },
    markNotified: async (id, at, purge) => {
      const s = subs.get(id);
      if (s) subs.set(id, { ...s, notified_at: at, purge_after: purge });
    },
    getPost: async (id) => posts.get(id) ?? null,
    getAccountPhone: async () => opts.accountPhone ?? null,
    deleteExpired: async (now) => {
      let n = 0;
      for (const [k, s] of subs) {
        if (s.purge_after < now) {
          subs.delete(k);
          n++;
        }
      }
      return n;
    },
    deleteByUser: async (uid) => {
      for (const [k, s] of subs) if (s.user_id === uid) subs.delete(k);
    },
  };
  return { store, subs, logs, posts };
}

const sentOk = vi.fn(async () => ({ ok: true, reason: 'sent' as const, messageId: 'M' })) as unknown as typeof sendAlimtalk;

describe('신청(질문 올리기)', () => {
  it('꺼져 있으면(스위치·표·저장소) off — 질문은 그대로 올라간다', async () => {
    const { store } = memStore();
    expect(await prepareSubscription(store, 'u', { on: true, phone: '01012345678' }, {})).toEqual({ ok: false, off: true });
    expect(await prepareSubscription(memStore({ ready: false }).store, 'u', { on: true, phone: '01012345678' }, ON)).toEqual({ ok: false, off: true });
    expect(await prepareSubscription(null, 'u', { on: true, phone: '01012345678' }, ON)).toEqual({ ok: false, off: true });
  });
  it('번호 형식 검사', async () => {
    const { store } = memStore();
    const r = await prepareSubscription(store, 'u', { on: true, phone: '02-123-4567' }, ON);
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(await prepareSubscription(store, 'u', { on: true, phone: '' }, ON)).toMatchObject({ ok: false, status: 400 });
    expect(await prepareSubscription(store, 'u', { on: true, phone: '010-1234-5678' }, ON)).toEqual({ ok: true, phone: '01012345678', source: 'form' });
  });
  it('계정(카카오) 번호를 기본값으로', async () => {
    const { store } = memStore({ accountPhone: '01055556666' });
    expect(await prepareSubscription(store, 'u', { on: true, useAccount: true }, ON)).toEqual({ ok: true, phone: '01055556666', source: 'kakao' });
    // 직접 적은 번호가 있으면 그게 우선
    expect(await prepareSubscription(store, 'u', { on: true, phone: '01012345678', useAccount: true }, ON)).toMatchObject({ phone: '01012345678', source: 'form' });
    expect(await prepareSubscription(memStore().store, 'u', { on: true, useAccount: true }, ON)).toMatchObject({ ok: false, status: 400 });
  });
  it(`같은 번호는 30일에 ${PHONE_MAX_PER_30D}번까지`, async () => {
    const { store } = memStore();
    for (let i = 1; i <= PHONE_MAX_PER_30D; i++) await saveSubscription(store, i, `u${i}`, '01012345678', 'form');
    expect(await prepareSubscription(store, 'x', { on: true, phone: '01012345678' }, ON)).toMatchObject({ ok: false, status: 429 });
    expect(await prepareSubscription(store, 'x', { on: true, phone: '01012345679' }, ON)).toMatchObject({ ok: true });
  });
  it('parseNotifyRequest', () => {
    expect(parseNotifyRequest(null)).toBeNull();
    expect(parseNotifyRequest({ on: false, phone: '010' })).toBeNull();
    expect(parseNotifyRequest({ on: true, phone: '010', useAccount: 'yes' })).toEqual({ on: true, phone: '010', useAccount: false });
  });
});

describe('알림(답변 등록)', () => {
  // 낮(한국 12:00)으로 고정 — 실제 시각이 밤이면 보류로 바뀌어 시험이 흔들리지 않게
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-22T03:00:00Z'), toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const setup = async () => {
    const m = memStore();
    m.posts.set(7, { id: 7, user_id: 'kakao:1', title: '34평 도배+강마루 견적\n580만원 적정한가요? 아주아주 긴 제목입니다', slug: '7-x', status: 'answered' });
    await saveSubscription(m.store, 7, 'kakao:1', '01012345678', 'form', new Date('2026-12-22T00:00:00Z'));
    return m;
  };

  it('신청한 글만, 한 번만 보낸다', async () => {
    const m = await setup();
    const send = vi.fn(sentOk);
    expect(await notifyAnswered(m.store, 7, 'ai_answer', { env: ON, send })).toBe('sent');
    expect(await notifyAnswered(m.store, 7, 'ai_answer', { env: ON, send })).toBe('duplicate');
    expect(send).toHaveBeenCalledTimes(1);
    expect(m.logs.get('7:ai_answer')).toMatchObject({ status: 'sent', last4: '5678' });
    // 운영자 답변은 종류가 달라 한 번 더(그것도 한 번만)
    expect(await notifyAnswered(m.store, 7, 'staff_reply', { env: ON, send })).toBe('sent');
    expect(await notifyAnswered(m.store, 7, 'staff_reply', { env: ON, send })).toBe('duplicate');
    expect(send).toHaveBeenCalledTimes(2);
    expect(await notifyAnswered(m.store, 8, 'ai_answer', { env: ON, send })).toBe('no_sub');
  });
  it('답이 아직 없으면(대기 중) 보내지 않고 찜도 안 한다', async () => {
    const m = await setup();
    m.posts.set(7, { ...m.posts.get(7)!, status: 'queued' });
    expect(await notifyAnswered(m.store, 7, 'ai_answer', { env: ON, send: sentOk })).toBe('not_answered');
    expect(m.logs.size).toBe(0);
  });
  it('글 주인이 신청자와 다르면 보내지 않는다', async () => {
    const m = await setup();
    m.posts.set(7, { ...m.posts.get(7)!, user_id: 'kakao:2' });
    expect(await notifyAnswered(m.store, 7, 'ai_answer', { env: ON, send: sentOk })).toBe('not_owner');
  });
  it('안전 모드면 dry 로 기록하고, 번호 지울 날짜를 30일 뒤로 당긴다', async () => {
    const m = await setup();
    const now = new Date('2026-12-23T00:00:00Z');
    const dry = vi.fn(async () => ({ ok: false, reason: 'not_configured' as const })) as unknown as typeof sendAlimtalk;
    expect(await notifyAnswered(m.store, 7, 'ai_answer', { env: ON, send: dry, now })).toBe('dry');
    expect(m.logs.get('7:ai_answer')?.status).toBe('dry');
    expect(m.subs.get(7)?.purge_after).toBe('2027-01-22T00:00:00.000Z');
  });
  it('보내기가 실패하거나 터져도 예외 없이 failed', async () => {
    const m = await setup();
    const boom = vi.fn(async () => {
      throw new Error('x');
    }) as unknown as typeof sendAlimtalk;
    expect(await notifyAnswered(m.store, 7, 'ai_answer', { env: ON, send: boom })).toBe('failed');
    const m2 = await setup();
    const bad = vi.fn(async () => ({ ok: false, reason: 'http_error' as const, status: 400 })) as unknown as typeof sendAlimtalk;
    expect(await notifyAnswered(m2.store, 7, 'ai_answer', { env: ON, send: bad })).toBe('failed');
    expect(m2.logs.get('7:ai_answer')?.reason).toBe('http_error:400');
  });
  it('표가 없거나 저장소가 없으면 off', async () => {
    expect(await notifyAnswered(memStore({ ready: false }).store, 7, 'ai_answer', { env: ON, send: sentOk })).toBe('off');
    expect(await notifyAnswered(null, 7, 'ai_answer' as NotifyKind, { env: ON, send: sentOk })).toBe('off');
  });
  it('템플릿 변수: 제목 한 줄·30자, 안 B 는 글번호 없음', () => {
    const v = templateVariables({ id: 7, title: '34평 도배+강마루 견적\n580만원 적정한가요? 아주아주 긴 제목입니다' }, undefined);
    expect(v['#{질문제목}']).not.toContain('\n');
    expect(v['#{질문제목}'].length).toBeLessThanOrEqual(30);
    expect(v['#{글번호}']).toBe('7');
    expect(templateVariables({ id: 7, title: '짧은 제목' }, 'B')).toEqual({ '#{질문제목}': '짧은 제목' });
  });
});

describe('밤 알림 보류(한국 21:00~08:00)', () => {
  // UTC → 한국 시간: +9
  const KST = (iso: string) => new Date(new Date(`${iso}+09:00`).getTime());
  const setup = async () => {
    const m = memStore();
    m.posts.set(7, { id: 7, user_id: 'kakao:1', title: '욕실 견적', slug: '7-x', status: 'answered' });
    await saveSubscription(m.store, 7, 'kakao:1', '01012345678', 'form', KST('2026-12-22T20:00:00'));
    return m;
  };

  it('밤 시간 경계', () => {
    expect(isQuietHours(KST('2026-12-22T20:59:59'))).toBe(false);
    expect(isQuietHours(KST('2026-12-22T21:00:00'))).toBe(true);
    expect(isQuietHours(KST('2026-12-23T03:00:00'))).toBe(true);
    expect(isQuietHours(KST('2026-12-23T07:59:59'))).toBe(true);
    expect(isQuietHours(KST('2026-12-23T08:00:00'))).toBe(false);
  });

  it('밤에 달린 답은 보내지 않고 held 로 찜 → 아침 첫 처리 때 한 번만 보낸다', async () => {
    const m = await setup();
    const send = vi.fn(async () => ({ ok: true, reason: 'sent' as const, messageId: 'M' })) as unknown as typeof sendAlimtalk;
    expect(await notifyAnswered(m.store, 7, 'ai_answer', { env: ON, send, now: KST('2026-12-22T23:30:00') })).toBe('held');
    expect(send).not.toHaveBeenCalled();
    expect(m.logs.get('7:ai_answer')?.status).toBe('held');
    expect(m.subs.get(7)?.notified_at).toBeNull();
    // 같은 밤에 또 불려도 두 번 찜하지 않는다
    expect(await notifyAnswered(m.store, 7, 'ai_answer', { env: ON, send, now: KST('2026-12-23T01:00:00') })).toBe('duplicate');
    // 아직 밤(07:59)이면 크론이 돌아도 안 보낸다
    expect(await flushHeld(m.store, { env: ON, send, now: KST('2026-12-23T07:59:00') })).toEqual({ sent: 0, dry: 0, failed: 0, skipped: 0 });
    expect(send).not.toHaveBeenCalled();
    // 08:00 이후 첫 처리
    expect(await flushHeld(m.store, { env: ON, send, now: KST('2026-12-23T08:05:00') })).toMatchObject({ sent: 1 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(m.logs.get('7:ai_answer')?.status).toBe('sent');
    expect(m.subs.get(7)?.notified_at).toBe(KST('2026-12-23T08:05:00').toISOString());
    // 낮 크론이 한 번 더 돌아도 다시 안 보낸다
    expect(await flushHeld(m.store, { env: ON, send, now: KST('2026-12-23T12:00:00') })).toMatchObject({ sent: 0 });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('보류 중에 신청이 지워졌으면(탈퇴) 보내지 않고 닫는다', async () => {
    const m = await setup();
    const send = vi.fn(async () => ({ ok: true, reason: 'sent' as const, messageId: 'M' })) as unknown as typeof sendAlimtalk;
    await notifyAnswered(m.store, 7, 'ai_answer', { env: ON, send, now: KST('2026-12-22T22:00:00') });
    await forgetUser(m.store, 'kakao:1');
    expect(await flushHeld(m.store, { env: ON, send, now: KST('2026-12-23T08:10:00') })).toMatchObject({ failed: 1 });
    expect(send).not.toHaveBeenCalled();
    expect(m.logs.get('7:ai_answer')).toMatchObject({ status: 'failed', reason: 'gone' });
  });

  it('기능이 꺼져 있으면 아침에도 실제로 보내지 않고 dry', async () => {
    const m = await setup();
    const dry = vi.fn(async () => ({ ok: false, reason: 'switch_off' as const })) as unknown as typeof sendAlimtalk;
    await notifyAnswered(m.store, 7, 'ai_answer', { env: {}, send: dry, now: KST('2026-12-22T22:00:00') });
    expect(await flushHeld(m.store, { env: {}, send: dry, now: KST('2026-12-23T08:00:00') })).toMatchObject({ dry: 1 });
    expect(m.logs.get('7:ai_answer')?.status).toBe('dry');
  });

  it('저장소가 없거나 표가 없으면 아무것도 안 한다', async () => {
    expect(await flushHeld(null, { now: KST('2026-12-23T09:00:00') })).toEqual({ sent: 0, dry: 0, failed: 0, skipped: 0 });
    expect(await flushHeld(memStore({ ready: false }).store, { now: KST('2026-12-23T09:00:00') })).toEqual({ sent: 0, dry: 0, failed: 0, skipped: 0 });
  });
});

describe('지우기·운영자·카카오 번호', () => {
  it('기한 지난 신청만 지운다', async () => {
    const m = memStore();
    await saveSubscription(m.store, 1, 'a', '01011112222', 'form', new Date('2026-09-01T00:00:00Z')); // 60일 지남
    await saveSubscription(m.store, 2, 'b', '01011113333', 'form', new Date('2026-12-20T00:00:00Z'));
    expect(await purgeExpired(m.store, new Date('2026-12-22T00:00:00Z'))).toBe(1);
    expect([...m.subs.keys()]).toEqual([2]);
    await forgetUser(m.store, 'b');
    expect(m.subs.size).toBe(0);
    expect(await purgeExpired(null)).toBe(0);
  });
  it('운영자 목록', () => {
    expect(isStaff('kakao:9', { ASK_STAFF_USER_IDS: 'kakao:1, kakao:9' })).toBe(true);
    expect(isStaff('kakao:2', { ASK_STAFF_USER_IDS: 'kakao:1' })).toBe(false);
    expect(isStaff('kakao:2', {})).toBe(false);
  });
  it('카카오 사용자 정보에서 번호', () => {
    expect(kakaoPhoneFromProfile({ kakao_account: { phone_number: '+82 10-1234-5678' } })).toBe('01012345678');
    expect(kakaoPhoneFromProfile({ kakao_account: {} })).toBeNull();
    expect(kakaoPhoneFromProfile(undefined)).toBeNull();
  });
});
