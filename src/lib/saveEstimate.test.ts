// 저장 요청·로그인 뒤 이어 저장하기 시험(2026-12-28)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyArea, createDefaultInput, setChoice, setExtra, setQty, toggleGroup } from './calc-v2/engine';
import { postEstimate, putPendingSave, takePendingSave } from './saveEstimate';
import { decodeFromUrl, encodeToUrl } from './url-params';

const body = { title: 'A안', input: {}, output: {} };
const reply = (status: number, json: unknown) => new Response(JSON.stringify(json), { status });
const oldest = { id: 'old', title: '첫 견적', created_at: '2026-11-03T03:00:00Z' };

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  vi.stubGlobal('window', { location: { origin: 'https://ulmadna.com' } });
});
afterEach(() => vi.unstubAllGlobals());

describe('postEstimate', () => {
  it('한도가 찼으면 무엇이 지워지는지 묻고, 그러라고 하면 그 견적을 짚어 다시 보낸다', async () => {
    const f = vi.fn().mockResolvedValueOnce(reply(409, { oldest, max: 10 })).mockResolvedValueOnce(reply(200, { id: 7 }));
    vi.stubGlobal('fetch', f);
    const ask = vi.fn<(message: string) => boolean>(() => true);
    expect(await postEstimate(body, ask)).toEqual({ status: 'saved', id: '7' });
    expect(ask.mock.calls[0][0]).toContain('첫 견적');
    expect(ask.mock.calls[0][0]).toContain('2026년 11월 03일');
    expect(JSON.parse(f.mock.calls[1][1].body).replaceId).toBe('old');
  });

  it('싫다고 하면 다시 보내지 않는다', async () => {
    const f = vi.fn().mockResolvedValue(reply(409, { oldest, max: 10 }));
    vi.stubGlobal('fetch', f);
    expect((await postEstimate(body, () => false)).status).toBe('cancelled');
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('비로그인·서버 오류·끊김', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(reply(401, {})).mockResolvedValueOnce(reply(500, {})).mockRejectedValueOnce(new Error('x')));
    expect((await postEstimate(body)).status).toBe('login');
    expect((await postEstimate(body)).status).toBe('failed');
    expect((await postEstimate(body)).status).toBe('failed');
  });
});

describe('로그인 뒤 이어 저장', () => {
  it('돌아온 주소로 다시 연 조건이 떠날 때와 같은 글자가 된다', () => {
    let i = applyArea(createDefaultInput(), 24);
    i = toggleGroup(toggleGroup(i, 'film'), 'aircon');
    i = setExtra(setQty(setChoice(i, 'flooring', 'wood'), 'bathroom', 'baths', 1), 'storage', 'closet', false);
    const q = new URL(encodeToUrl(i)).search;
    const back = decodeFromUrl(new URLSearchParams(q))!;
    expect(new URL(encodeToUrl(back)).search).toBe(q);
  });

  it('한 번만, 같은 조건일 때만, 30분 안에만 꺼내진다', () => {
    putPendingSave('A안', '?a=34', 0);
    expect(takePendingSave('?a=34', 1000)?.title).toBe('A안');
    expect(takePendingSave('?a=34', 1000)).toBeNull();
    putPendingSave('A안', '?a=34', 0);
    expect(takePendingSave('?a=24', 1000)).toBeNull();
    putPendingSave('A안', '?a=34', 0);
    expect(takePendingSave('?a=34', 31 * 60_000)).toBeNull();
  });
});
