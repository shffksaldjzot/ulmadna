// 알림톡 보내기 — 안전 모드·서명·요청 모양 시험(실제로 보내지 않음, 가짜 fetch) 2026-12-22
import crypto from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { alimtalkReadiness, buildSolapiBody, isPhoneAllowed, sendAlimtalk, solapiAuthHeader, type AlimtalkEnv } from '../alimtalk';

const FULL: AlimtalkEnv = {
  ASK_NOTIFY_ENABLED: '1',
  SOLAPI_API_KEY: 'k',
  SOLAPI_API_SECRET: 's',
  SOLAPI_PF_ID: 'KA01PFTEST',
  SOLAPI_TEMPLATE_ASK_ANSWER: 'KA01TPTEST',
  SOLAPI_SENDER: '02-000-0000',
};
const okFetch = () => vi.fn(async () => new Response(JSON.stringify({ messageId: 'M1', statusCode: '2000' }), { status: 200 })) as unknown as typeof fetch;

describe('안전 모드', () => {
  it('스위치가 꺼져 있으면 보내지 않는다', async () => {
    const f = okFetch();
    const r = await sendAlimtalk({ to: '01012345678', variables: {} }, { env: { ...FULL, ASK_NOTIFY_ENABLED: '' }, fetchImpl: f });
    expect(r).toEqual({ ok: false, reason: 'switch_off' });
    expect(f).not.toHaveBeenCalled();
  });
  it('설정이 하나라도 빠지면 보내지 않고 빠진 이름만 알려 준다', async () => {
    for (const k of ['SOLAPI_API_KEY', 'SOLAPI_API_SECRET', 'SOLAPI_PF_ID', 'SOLAPI_TEMPLATE_ASK_ANSWER', 'SOLAPI_SENDER'] as const) {
      const env = { ...FULL, [k]: '' };
      expect(alimtalkReadiness(env).missing).toEqual([k]);
      const f = okFetch();
      const r = await sendAlimtalk({ to: '01012345678', variables: {} }, { env, fetchImpl: f });
      expect(r.reason).toBe('not_configured');
      expect(f).not.toHaveBeenCalled();
    }
  });
  it('시험 허용 목록 밖 번호는 보내지 않는다', async () => {
    const f = okFetch();
    const r = await sendAlimtalk({ to: '01012345678', variables: {} }, { env: { ...FULL, ALIMTALK_ONLY_PHONES: '010-9999-8888' }, fetchImpl: f });
    expect(r.reason).toBe('only_phones');
    expect(f).not.toHaveBeenCalled();
    expect(isPhoneAllowed('01099998888', '010-9999-8888, 01011112222')).toBe(true);
    expect(isPhoneAllowed('01012345678', '')).toBe(true);
  });
  it('잘못된 번호', async () => {
    const r = await sendAlimtalk({ to: '02-123-4567', variables: {} }, { env: FULL, fetchImpl: okFetch() });
    expect(r.reason).toBe('bad_phone');
  });
});

describe('보내기(가짜 응답)', () => {
  it('솔라피 모양대로 한 번 부르고 메시지 번호를 돌려준다', async () => {
    const f = okFetch();
    const r = await sendAlimtalk({ to: '010-1234-5678', variables: { '#{질문제목}': '34평 도배' } }, { env: FULL, fetchImpl: f });
    expect(r).toEqual({ ok: true, reason: 'sent', messageId: 'M1' });
    const [url, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0];
    expect(url).toBe('https://api.solapi.com/messages/v4/send');
    const body = JSON.parse(String(init.body));
    expect(body.message.to).toBe('01012345678');
    expect(body.message.from).toBe('020000000');
    expect(body.message.kakaoOptions).toEqual({ pfId: 'KA01PFTEST', templateId: 'KA01TPTEST', variables: { '#{질문제목}': '34평 도배' } });
    expect(body.message.kakaoOptions.disableSms).toBeUndefined(); // 대체 문자 켜짐
    expect(String((init.headers as Record<string, string>).Authorization)).toMatch(/^HMAC-SHA256 apiKey=k, date=.+, salt=[0-9a-f]{32}, signature=[0-9a-f]{64}$/);
  });
  it('실패 응답·네트워크 오류는 예외 없이 사유만', async () => {
    const bad = vi.fn(async () => new Response('{"errorCode":"x","to":"01012345678"}', { status: 400 })) as unknown as typeof fetch;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await sendAlimtalk({ to: '01012345678', variables: {} }, { env: FULL, fetchImpl: bad })).toEqual({ ok: false, reason: 'http_error', status: 400 });
    expect(warn.mock.calls.flat().join(' ')).not.toContain('01012345678'); // 로그에 번호 없음
    const boom = vi.fn(async () => {
      throw new Error('connect fail');
    }) as unknown as typeof fetch;
    expect((await sendAlimtalk({ to: '01012345678', variables: {} }, { env: FULL, fetchImpl: boom })).reason).toBe('network_error');
    warn.mockRestore();
  });
  it('서명은 date+salt 를 비밀값으로 HMAC-SHA256', () => {
    const h = solapiAuthHeader('KEY', 'SECRET', '2026-12-22T00:00:00.000Z', 'abc');
    const sig = crypto.createHmac('sha256', 'SECRET').update('2026-12-22T00:00:00.000Zabc').digest('hex');
    expect(h).toBe(`HMAC-SHA256 apiKey=KEY, date=2026-12-22T00:00:00.000Z, salt=abc, signature=${sig}`);
    expect(buildSolapiBody({ to: '01012345678', from: '010-1111-2222', pfId: 'p', templateId: 't', variables: {} }).message.from).toBe('01011112222');
  });
});
