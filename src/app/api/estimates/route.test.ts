// 견적 저장 API 시험(2026-12-28) — 가짜 로그인·가짜 DB. 한도(10개)가 찼을 때 말없이 지우지 않는지 본다.
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { id: string; user_id: string; title: string; created_at: string; input: unknown; output: unknown };
const db = vi.hoisted(() => ({ rows: [] as Row[], failInsert: false, user: 'me' as string | null, seq: 0 }));

vi.mock('@/lib/auth', () => ({ auth: async () => (db.user ? { user: { id: db.user } } : null) }));
vi.mock('@/lib/supabase', () => ({
  getSupabaseAdmin: () => ({
    from: () => {
      const eq: [string, unknown][] = [];
      let op: 'select' | 'insert' | 'delete' = 'select';
      let added: Row | null = null;
      let asc = true;
      const hit = (r: Row) => eq.every(([k, v]) => (r as unknown as Record<string, unknown>)[k] === v);
      const run = () => {
        if (op === 'insert') return db.failInsert ? { data: null, error: { message: 'violates constraint' } } : { data: added, error: null };
        if (op === 'delete') {
          db.rows = db.rows.filter((r) => !hit(r));
          return { data: null, error: null };
        }
        return { data: db.rows.filter(hit).sort((a, b) => (asc ? 1 : -1) * a.created_at.localeCompare(b.created_at)), error: null };
      };
      const q = {
        select: () => q,
        eq: (k: string, v: unknown) => (eq.push([k, v]), q),
        order: (_: string, o: { ascending: boolean }) => ((asc = o.ascending), q),
        limit: () => q,
        single: () => q,
        delete: () => ((op = 'delete'), q),
        insert: (r: Omit<Row, 'id' | 'created_at'>) => {
          op = 'insert';
          added = { ...r, id: `new${++db.seq}`, created_at: `2026-12-28T00:00:${String(db.seq).padStart(2, '0')}Z` } as Row;
          if (!db.failInsert) db.rows.push(added);
          return q;
        },
        then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
      };
      return q;
    },
  }),
}));

import { POST } from './route';

const post = (body: unknown) => POST(new Request('http://x/api/estimates', { method: 'POST', body: JSON.stringify(body) }));
const estimate = { title: '34평 A안', input: { v: 5 }, output: { total: 100, perPyeong: 3, subtotal: 97, totalWithVat: 110 } };
const fill = (n: number, user = 'me') => {
  for (let i = 1; i <= n; i++) db.rows.push({ id: `${user}${i}`, user_id: user, title: `견적 ${i}`, created_at: `2026-11-${String(i).padStart(2, '0')}T00:00:00Z`, input: {}, output: {} });
};
const mine = () => db.rows.filter((r) => r.user_id === 'me').map((r) => r.id);

beforeEach(() => {
  Object.assign(db, { rows: [], failInsert: false, user: 'me', seq: 0 });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('POST /api/estimates', () => {
  it('로그인하지 않으면 401', async () => {
    db.user = null;
    expect((await post(estimate)).status).toBe(401);
  });

  it('저장하는 금액은 예전과 같은 공급가다(부가세 포함액으로 바꾸지 않는다)', async () => {
    const res = await post(estimate);
    expect(res.status).toBe(200);
    expect(db.rows[0].output).toMatchObject({ total: 100, perPyeong: 3, subtotal: 97 });
  });

  it('10개가 차면 아무것도 지우지 않고 가장 오래된 것을 알려 준다', async () => {
    fill(10);
    const res = await post(estimate);
    expect(res.status).toBe(409);
    expect((await res.json()).oldest).toMatchObject({ id: 'me1', title: '견적 1' });
    expect(mine()).toHaveLength(10);
  });

  it('지워도 된다고 한 견적을 짚어 보내면 그것만 바뀐다', async () => {
    fill(10);
    fill(3, 'other');
    expect((await post({ ...estimate, replaceId: 'me1' })).status).toBe(200);
    expect(mine()).toHaveLength(10);
    expect(mine()).not.toContain('me1');
    expect(db.rows.filter((r) => r.user_id === 'other')).toHaveLength(3);
  });

  it('가장 오래된 것이 아닌 번호·남의 번호로는 지우거나 한도를 넘길 수 없다', async () => {
    fill(10);
    fill(1, 'other');
    for (const replaceId of ['me5', 'other1', 'x']) expect((await post({ ...estimate, replaceId })).status).toBe(409);
    expect(db.rows).toHaveLength(11);
  });

  it('넣기가 실패하면 옛 견적이 그대로 있고, DB 오류문을 내보내지 않는다', async () => {
    fill(10);
    db.failInsert = true;
    const res = await post({ ...estimate, replaceId: 'me1' });
    expect(res.status).toBe(500);
    expect((await res.json()).error).not.toContain('constraint');
    expect(mine()).toContain('me1');
  });

  it('내용이 없으면 400', async () => {
    expect((await post({ title: 'x' })).status).toBe(400);
  });
});
