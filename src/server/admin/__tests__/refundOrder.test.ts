// ─────────────────────────────────────────────────────────────
// 관리자 환불 단추 시험 (2026년 12월 26일)
//   /admin/ads "환불" 과 /admin/advertisers "반려(환불)" 이 같은 함수를 쓰고,
//   카드 취소가 성공한 뒤에만 주문이 환불로 바뀌는지 본다.
//   포트원 요청(fetch)·DB 는 전부 가짜다(실제 결제 취소·운영 DB 쓰기 없음).
// ─────────────────────────────────────────────────────────────
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeFakeSupabase } from '@/server/test-stubs/fakeSupabase';

let fake = makeFakeSupabase();
vi.mock('@/lib/ask/server', () => ({ adminOrNull: () => fake.client }));
vi.mock('@/lib/adminAuth', () => ({ isAdminRequest: () => true }));

/** 가짜 포트원: 취소 요청을 받은 결제 번호를 적고, 시험이 정한 답을 준다 */
const calls: string[] = [];
let answer: (id: string) => Response | Promise<Response>;
const okAnswer = () => Response.json({ cancellation: { status: 'SUCCEEDED' } });

beforeEach(() => {
  calls.length = 0;
  answer = okAnswer;
  vi.stubEnv('PORTONE_API_SECRET', 'test-only');
  vi.stubGlobal('fetch', async (url: string) => {
    const id = /payments\/([^/]+)\/cancel$/.exec(String(url))?.[1];
    if (!id) throw new Error('예상 밖 요청');
    calls.push(id);
    return answer(id);
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const order = (o: Record<string, unknown> = {}) => ({
  id: 1, advertiser_id: 7, slot_kind: 'AD-H', sido: '11', process: null, start_date: '2026-12-01', end_date: '2026-12-30', units: 1,
  amount: 100000, vat: 10000, pay_method: 'card', pay_status: 'paid', pay_ref: null, run_status: 'live', note: null, ...o,
});
const pay = (o: Record<string, unknown> = {}) => ({
  payment_id: 'ulm-new', advertiser_id: 7, kind: 'new', order_id: 1, units: 1, amount: 100000, vat: 10000, total: 110000, status: 'paid', ...o,
});
const setup = (o: Record<string, unknown>, pays: Record<string, unknown>[]) => {
  fake = makeFakeSupabase({ tables: { ad_orders: [order(o)], partner_payments: pays } });
};
/** /admin/ads 환불 단추가 보내는 요청 그대로 */
async function press(reason = '') {
  const { POST } = await import('@/app/api/admin/ads/route');
  const res = await POST(new Request('http://x/api/admin/ads', { method: 'POST', body: JSON.stringify({ action: 'pay', id: 1, status: 'refunded', reason }) }));
  return { status: res.status, body: (await res.json()) as { ok?: boolean; error?: string } };
}

describe('/admin/ads 환불', () => {
  it('카드 주문: 포트원 취소 성공 → 주문 환불·중지, 결제 기록 환불', async () => {
    setup({}, [pay()]);
    expect((await press('요청')).status).toBe(200);
    expect(calls).toEqual(['ulm-new']);
    expect(fake.tables.ad_orders[0]).toMatchObject({ pay_status: 'refunded', run_status: 'stopped' });
    expect(fake.tables.partner_payments[0].status).toBe('refunded');
  });

  it.each([
    ['카드사 거절', () => Response.json({ type: 'PG_PROVIDER', pgMessage: '취소 기간 지남' }, { status: 502 }), '취소 기간 지남'],
    ['200 이지만 취소 상태가 실패', () => Response.json({ cancellation: { status: 'FAILED' } }), '거절'],
    ['취소가 아직 안 끝남', () => Response.json({ cancellation: { status: 'REQUESTED' } }), '아직 끝나지 않았어요'],
    ['연결 끊김', () => Promise.reject(new Error('net')), '답을 받지 못했어요'],
  ])('카드 주문: 취소 실패(%s) → 아무것도 안 바뀌고 이유를 돌려준다', async (_n, a, msg) => {
    setup({}, [pay()]);
    answer = a;
    const r = await press();
    expect(r.status).toBe(400);
    expect(r.body.error).toContain(msg);
    expect(fake.tables.ad_orders[0]).toMatchObject({ pay_status: 'paid', run_status: 'live' });
    expect(fake.tables.partner_payments[0].status).toBe('paid');
  });

  it('카드 결제 없는 주문(계좌이체): 포트원을 부르지 않고 상태만 바꾼다', async () => {
    setup({ pay_method: 'bank' }, []);
    expect((await press()).status).toBe(200);
    expect(calls).toEqual([]);
    expect(fake.tables.ad_orders[0]).toMatchObject({ pay_status: 'refunded', run_status: 'stopped', note: null });
  });

  it('이미 환불된 주문·연달아 두 번 눌러도 취소는 한 번만', async () => {
    setup({}, [pay()]);
    await press();
    const again = await press();
    expect(again.status).toBe(400);
    expect(again.body.error).toContain('이미 환불');
    expect(calls).toHaveLength(1);
  });

  it('포트원에서 이미 취소된 결제면 장부를 맞춘다', async () => {
    setup({}, [pay()]);
    answer = () => Response.json({ type: 'PAYMENT_ALREADY_CANCELLED' }, { status: 409 });
    expect((await press()).status).toBe(200);
    expect(fake.tables.ad_orders[0].pay_status).toBe('refunded');
  });

  it('카드로 연장한 주문: 연장 결제까지 모두 취소한 뒤 환불', async () => {
    setup({ end_date: '2027-01-29', units: 2, amount: 200000, vat: 20000 }, [pay(), pay({ payment_id: 'ulm-ext', kind: 'extend' })]);
    expect((await press()).status).toBe(200);
    expect(calls).toEqual(['ulm-ext', 'ulm-new']);
    expect(fake.tables.partner_payments.every((p) => p.status === 'refunded')).toBe(true);
    expect(fake.tables.ad_orders[0].pay_status).toBe('refunded');
  });

  it('연장은 취소됐는데 첫 결제가 실패하면 환불로 안 바뀌고, 다시 누르면 남은 것만 취소', async () => {
    setup({ units: 2 }, [pay(), pay({ payment_id: 'ulm-ext', kind: 'extend' })]);
    answer = (id) => (id === 'ulm-new' ? Response.json({ message: '오류' }, { status: 500 }) : okAnswer());
    const r = await press();
    expect(r.body.error).toContain('2건 중 1건은 취소됨');
    expect(fake.tables.ad_orders[0].pay_status).toBe('paid');
    answer = okAnswer;
    expect((await press()).status).toBe(200);
    expect(calls).toEqual(['ulm-ext', 'ulm-new', 'ulm-new']);
  });

  it('결제 기록에 주문 번호가 빠졌어도 주문의 결제 번호로 찾아 취소', async () => {
    setup({ pay_ref: 'ulm-new' }, [pay({ order_id: null })]);
    expect((await press()).status).toBe(200);
    expect(calls).toEqual(['ulm-new']);
    expect(fake.tables.ad_orders[0].pay_status).toBe('refunded');
  });

  it('결제 기록을 읽지 못하면 아무것도 바꾸지 않는다', async () => {
    setup({}, [pay()]);
    const from = fake.client.from;
    fake.client.from = ((name: string) => {
      if (name !== 'partner_payments') return from(name);
      const q = { select: () => q, eq: () => q, then: (res: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { message: 'x' } }).then(res) };
      return q;
    }) as unknown as typeof from;
    expect((await press()).status).toBe(400);
    expect(calls).toEqual([]);
    expect(fake.tables.ad_orders[0].pay_status).toBe('paid');
  });
});

describe('/admin/advertisers 반려(환불) — 같은 함수', () => {
  it('카드 주문은 취소, 계좌이체 주문은 사유만 메모에', async () => {
    const { rejectOrder } = await import('@/server/admin/advertisers');
    setup({}, [pay()]);
    expect(await rejectOrder(7, 1, '문구')).toEqual({ ok: true, data: { card: true } });
    expect(calls).toEqual(['ulm-new']);
    setup({ pay_method: 'bank' }, []);
    expect(await rejectOrder(7, 1, '문구')).toEqual({ ok: true, data: { card: false } });
    expect(fake.tables.ad_orders[0]).toMatchObject({ pay_status: 'refunded', note: '반려: 문구' });
    expect((await rejectOrder(8, 1, '')).ok).toBe(false); // 남의 주문
    expect(calls).toHaveLength(1);
  });
});
