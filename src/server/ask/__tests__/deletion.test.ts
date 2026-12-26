// ─────────────────────────────────────────────────────────────
// 물어보기 글 삭제 시험 (2026년 12월 26일)
//   권한 · 비노출 · 복구 원상 · 사진 옮기기 실패 · 연타 · 완전 삭제 · 보관 기간.
//   DB·보관함·로그인은 전부 가짜다(운영 DB 를 읽지도 쓰지도 않음).
// ─────────────────────────────────────────────────────────────
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeFakeSupabase } from '@/server/test-stubs/fakeSupabase';

let fake = makeFakeSupabase();
let uid: string | null = null;
let admin = false;
const revalidated: string[] = [];
vi.mock('@/lib/supabase', () => ({ getSupabaseAdmin: () => fake.client }));
vi.mock('@/lib/auth', () => ({ auth: async () => (uid ? { user: { id: uid } } : null) }));
vi.mock('@/lib/adminAuth', () => ({ isAdminRequest: () => admin }));
vi.mock('next/cache', () => ({ revalidatePath: (p: string) => revalidated.push(p) }));

import { DELETE } from '@/app/api/ask/posts/[id]/route';
import { GET as listGet } from '@/app/api/ask/posts/route';
import { POST as adminPost } from '@/app/api/admin/ask-delete/route';
import { POST as reportPost } from '@/app/api/ask/report/route';
import { POST as feedbackPost } from '@/app/api/ask/feedback/route';
import { POST as commentPost } from '@/app/api/ask/comments/route';
import { answeredForSitemap, countPosts, getPostById, listPosts, popularPosts, postsFromBlog, similarPosts } from '@/lib/ask/server';
import { listAskForAdmin, listDeletedAskForAdmin, setAskHidden } from '@/server/admin/stats';
import { supabaseNotifyStore } from '@/server/notify/askNotify';
import { ASK_DELETED_KEEP_DAYS } from '@/lib/ask/constants';
import { keepDaysLeft, lockDeletedPhotos, purgeExpiredPosts, restorePost, retryPendingPhotos, softDeletePost } from '../deletion';

type Row = Record<string, unknown>;
const ME = 'kakao:1';
const OTHER = 'kakao:2';
const PUB1 = 'ask-photos/masked/7/1.jpg';
const PUB2 = 'ask-photos/masked/7/2.jpg';
const KEPT1 = 'ask-photos-raw/deleted/7/masked/7/1.jpg';
const KEPT2 = 'ask-photos-raw/deleted/7/masked/7/2.jpg';

const post = (o: Row = {}): Row => ({
  id: 7, slug: '7-견적', user_id: ME, nickname: '나', kind: 'estimate', category: 'estimate', title: '견적 봐주세요', body: '본문', pyeong: 34, type_code: '84', region: '경기',
  trades: ['도배'], from_slug: 'some-post', status: 'answered', view_count: 3, comment_count: 1, answered_at: '2026-12-01T00:10:00Z',
  created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:10:00Z',
  photos: [{ raw: `${ME}/20261201/a.jpg`, masked: 'masked/7/1.jpg' }, { raw: `${ME}/20261201/b.jpg`, masked: 'masked/7/2.jpg' }],
  deleted_at: null, deleted_by: null, deleted_prev_status: null, photos_archived_at: null, ...o,
});

/** DB 장치(ask_posts_keep_deleted) 흉내 — 진짜 SQL 은 PGlite 로 따로 확인했다 */
const keepDeleted = (old: Row, next: Row): Row => {
  if (old.deleted_at && next.deleted_at) {
    if (next.status !== 'hidden') return { ...next, deleted_prev_status: next.status, status: 'hidden' };
    if (next.photos !== old.photos) return { ...next, photos_archived_at: null };
  }
  return next;
};

function setup(o: Row = {}, extra: Row[] = []) {
  fake = makeFakeSupabase({
    tables: {
      ask_posts: [post(o), ...extra],
      ask_answers: [{ id: 70, post_id: 7, version: 1, body_md: '답', summary: '요약', basis: {} }],
      ask_comments: [], ask_feedback: [], ask_reports: [], ask_notify_log: [{ id: 1, post_id: 7 }, { id: 2, post_id: 8 }],
      ask_profiles: [{ user_id: ME, nickname: '나' }],
    },
    beforeUpdate: { ask_posts: keepDeleted },
  });
  for (const f of [PUB1, PUB2, `ask-photos-raw/${ME}/20261201/a.jpg`, `ask-photos-raw/${ME}/20261201/b.jpg`, 'ask-photos/masked/8/1.jpg']) fake.files.set(f, new Uint8Array([1]));
}
const sb = () => fake.client as never;
const row = () => fake.tables.ask_posts.find((r) => r.id === 7)!;
const has = (...keys: string[]) => keys.map((k) => fake.files.has(k));
const del = async (id: string | number = 7) => (await DELETE(new Request('http://x', { method: 'DELETE' }), { params: Promise.resolve({ id: String(id) }) })).status;
const adm = async (body: Row) => (await adminPost(new Request('http://x', { method: 'POST', body: JSON.stringify(body) }))).status;
const json = (body: Row) => new Request('http://x', { method: 'POST', body: JSON.stringify(body) });

beforeEach(() => {
  uid = ME;
  admin = false;
  revalidated.length = 0;
  setup();
  for (const m of ['info', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => {});
});

describe('권한', () => {
  it('비로그인 401, 남의 글 403, 없는 글 404, 이상한 번호 400 — 글은 그대로', async () => {
    const before = { ...row() };
    uid = null;
    expect(await del()).toBe(401);
    uid = OTHER;
    expect(await del()).toBe(403);
    expect(await del(999)).toBe(404);
    expect(await del('7abc')).toBe(400);
    expect(row()).toEqual(before);
    expect(has(PUB1, PUB2)).toEqual([true, true]);
    expect(revalidated).toEqual([]);
  });

  it('본인 200 → 다시 누르면 410, 남에게는 지워진 글도 404', async () => {
    expect(await del()).toBe(200);
    expect(row()).toMatchObject({ status: 'hidden', deleted_by: 'author', deleted_prev_status: 'answered', title: '견적 봐주세요', body: '본문' });
    expect(row().deleted_at).toBeTruthy();
    expect(revalidated).toEqual(['/ask', '/ask/[slug]', '/sitemap.xml']);
    expect(await del()).toBe(410);
    uid = OTHER;
    expect(await del()).toBe(404);
  });

  it('관리자 쿠키가 없으면 401, 있으면 아무 글이나 보관 삭제', async () => {
    for (const action of ['delete', 'restore', 'purge', 'lock-photos']) expect(await adm({ id: 7, action, confirm: 7 })).toBe(401);
    expect(row().deleted_at).toBeNull();
    admin = true;
    expect(await adm({ id: 7, action: 'delete' })).toBe(200);
    expect(row().deleted_by).toBe('admin');
  });

  it('삭제 칸이 없는 DB(SQL 적용 전)면 503, 글은 그대로 보인다', async () => {
    for (const k of ['deleted_at', 'deleted_by', 'deleted_prev_status', 'photos_archived_at']) delete row()[k];
    expect(await del()).toBe(503);
    expect(await getPostById(7)).not.toBeNull();
  });
});

describe('삭제 뒤 비노출', () => {
  it('글·목록·내 질문·인기·비슷한 질문·블로그·사이트맵·개수에서 모두 빠진다', async () => {
    const seen = async () => ({
      post: !!(await getPostById(7)),
      list: (await listPosts()).items.length,
      mine: (await listPosts({ userId: ME })).items.length,
      popular: (await popularPosts()).length,
      similar: (await similarPosts({ id: 99, trades: ['도배'] })).filter((x) => x.id === 7).length > 0,
      blog: (await postsFromBlog('some-post')).length,
      sitemap: (await answeredForSitemap()).length,
      count: await countPosts(),
      admin: (await listAskForAdmin())!.length,
    });
    // 가짜 DB 는 overlaps 를 모르므로 비슷한 질문은 공정 없이 본다
    const similar = async () => (await similarPosts({ id: 99, trades: [] })).length;
    expect(await similar()).toBe(1);
    expect({ ...(await seen()), similar: 0 }).toEqual({ post: true, list: 1, mine: 1, popular: 1, similar: 0, blog: 1, sitemap: 1, count: 1, admin: 1 });
    expect(await del()).toBe(200);
    expect(await similar()).toBe(0);
    expect(await seen()).toEqual({ post: false, list: 0, mine: 0, popular: 0, similar: false, blog: 0, sitemap: 0, count: 0, admin: 0 });
    const res = await listGet(new Request('http://x/api/ask/posts?mine=1'));
    expect(((await res.json()) as { items: unknown[] }).items).toEqual([]);
  });

  it('원래 숨김이던 글도 내 질문에서 빠진다', async () => {
    setup({ status: 'hidden' });
    expect((await listPosts({ userId: ME })).items).toHaveLength(1);
    expect(await del()).toBe(200);
    expect((await listPosts({ userId: ME })).items).toHaveLength(0);
  });

  it('댓글·신고·답변 평가를 안 받고, 답변 알림도 안 나간다', async () => {
    await del();
    expect((await commentPost(json({ postId: 7, body: '댓글' }))).status).toBe(404);
    expect((await reportPost(json({ postId: 7 }))).status).toBe(404);
    expect((await feedbackPost(json({ answerId: 70, kind: 'helpful' }))).status).toBe(404);
    expect(await supabaseNotifyStore(sb()).getPost(7)).toBeNull();
  });

  it('관리자 [표시]로는 삭제 글이 되살아나지 않는다', async () => {
    await del();
    expect(await setAskHidden(7, false)).toBe(false);
    expect(row().status).toBe('hidden');
  });

  it('답변기가 뒤늦게 답변됨으로 바꾸고 사진을 올려도 안 보이고, 사진은 다시 잠긴다', async () => {
    setup({ status: 'queued', photos: [{ raw: `${ME}/20261201/a.jpg`, masked: null }] });
    fake.files.delete(PUB1);
    fake.files.delete(PUB2);
    await del();
    fake.files.set(PUB1, new Uint8Array([2]));
    await fake.client.from('ask_posts').update({ photos: [{ raw: `${ME}/20261201/a.jpg`, masked: 'masked/7/1.jpg' }] }).eq('id', 7);
    await fake.client.from('ask_posts').update({ status: 'answered' }).eq('id', 7);
    expect(await getPostById(7)).toBeNull();
    expect(row()).toMatchObject({ status: 'hidden', deleted_prev_status: 'answered', photos_archived_at: null });
    expect(await lockDeletedPhotos(sb(), 7)).toBe(true);
    expect(has(PUB1, KEPT1)).toEqual([false, true]);
  });
});

describe('사진', () => {
  it('삭제하면 공개 자리에서 사라지고 비공개에 남는다. 다른 글 사진·원본은 그대로', async () => {
    await del();
    expect(has(PUB1, PUB2, KEPT1, KEPT2)).toEqual([false, false, true, true]);
    expect(has('ask-photos/masked/8/1.jpg', `ask-photos-raw/${ME}/20261201/a.jpg`)).toEqual([true, true]);
    expect(row().photos_archived_at).toBeTruthy();
  });

  it('photos 칸에 안 적힌 채 공개 폴더에 남은 사진도 옮긴다', async () => {
    setup({ photos: [{ raw: `${ME}/20261201/a.jpg`, masked: null }] });
    await del();
    expect(has(PUB1, PUB2, KEPT1, KEPT2)).toEqual([false, false, true, true]);
  });

  it('옮기기에 실패해도 글은 가려지고 "아직 못 옮김"으로 남아, 다시 하면 끝난다', async () => {
    fake.fail.move = '2.jpg';
    expect(await del()).toBe(200);
    expect(await getPostById(7)).toBeNull();
    expect(row().photos_archived_at).toBeNull();
    expect((await listDeletedAskForAdmin())![0].photosLocked).toBe(false);
    expect(has(PUB1, PUB2)).toEqual([false, true]);
    fake.fail.move = '';
    await retryPendingPhotos(sb());
    expect(has(PUB1, PUB2, KEPT1, KEPT2)).toEqual([false, false, true, true]);
    expect((await listDeletedAskForAdmin())![0].photosLocked).toBe(true);
  });

  it('복구 중 사진이 실패하면 글은 삭제된 채로, 사진은 다시 비공개로', async () => {
    await del();
    fake.fail.move = 'deleted/7/masked/7/2.jpg';
    expect(await restorePost(sb(), 7)).toEqual({ ok: false, code: 'photo' });
    expect(row().deleted_at).toBeTruthy();
    expect(has(PUB1, PUB2, KEPT1, KEPT2)).toEqual([false, false, true, true]);
    expect(row().photos_archived_at).toBeTruthy();
  });
});

describe('복구', () => {
  it.each(['answered', 'hidden'])('지우기 전(%s) 그대로 돌아온다 — 상태·사진 경로·파일', async (status) => {
    setup({ status });
    const before = { ...row() };
    const files = [...fake.files.keys()].sort();
    await del();
    admin = true;
    expect(await adm({ id: 7, action: 'restore' })).toBe(200);
    expect(row()).toEqual(before);
    expect([...fake.files.keys()].sort()).toEqual(files);
    expect(await adm({ id: 7, action: 'restore' })).toBe(409);
  });

  it('답이 없던 글은 대기로 돌아와 답변기가 다시 집는다', async () => {
    setup({ status: 'queued' });
    fake.tables.ask_answers = [];
    await del();
    expect(await restorePost(sb(), 7)).toEqual({ ok: true });
    expect(row().status).toBe('queued');
  });
});

describe('연타', () => {
  it('동시에 세 번 눌러도 한 번만 처리되고 사진을 잃지 않는다', async () => {
    const codes = (await Promise.all([del(), del(), del()])).sort();
    expect(codes).toEqual([200, 410, 410]);
    expect(row().deleted_prev_status).toBe('answered');
    expect(has(KEPT1, KEPT2)).toEqual([true, true]);
  });

  it('사진 잠그기·복구가 겹쳐 불려도 사진은 한 벌 남는다', async () => {
    await softDeletePost(sb(), 7, { admin: true });
    await Promise.all([lockDeletedPhotos(sb(), 7), lockDeletedPhotos(sb(), 7)]);
    expect(has(KEPT1, KEPT2)).toEqual([true, true]);
    const r = await Promise.all([restorePost(sb(), 7), restorePost(sb(), 7)]);
    expect(r.every((x) => x.ok)).toBe(true);
    expect(row()).toMatchObject({ status: 'answered', deleted_at: null });
    expect(has(PUB1, PUB2, KEPT1, KEPT2)).toEqual([true, true, false, false]);
  });
});

describe('완전 삭제 · 보관 기간', () => {
  it('확인 값이 없으면 400, 보관 삭제 전이면 409', async () => {
    admin = true;
    expect(await adm({ id: 7, action: 'purge', confirm: 7 })).toBe(409);
    await adm({ id: 7, action: 'delete' });
    expect(await adm({ id: 7, action: 'purge' })).toBe(400);
    expect(row()).toBeTruthy();
  });

  it('글 줄·발송 기록·사진(가린 것·원본)을 지우고 다른 글은 안 건드린다', async () => {
    setup({}, [post({ id: 8, user_id: OTHER, photos: [{ raw: `${OTHER}/x.jpg`, masked: 'masked/8/1.jpg' }] })]);
    admin = true;
    await adm({ id: 7, action: 'delete' });
    expect(await adm({ id: 7, action: 'purge', confirm: 7 })).toBe(200);
    expect(fake.tables.ask_posts.map((r) => r.id)).toEqual([8]);
    expect(fake.tables.ask_notify_log.map((r) => r.post_id)).toEqual([8]);
    expect([...fake.files.keys()]).toEqual(['ask-photos/masked/8/1.jpg']);
  });

  it('사진을 못 지우면 글 줄도 남긴다(주인 없는 사진 방지)', async () => {
    admin = true;
    await adm({ id: 7, action: 'delete' });
    fake.fail.remove = true;
    expect(await adm({ id: 7, action: 'purge', confirm: 7 })).toBe(502);
    expect(row()).toBeTruthy();
  });

  it('남의 폴더를 가리키는 원본 경로는 지우지 않는다', async () => {
    setup({ photos: [{ raw: `${OTHER}/x.jpg`, masked: null }] });
    fake.files.set(`ask-photos-raw/${OTHER}/x.jpg`, new Uint8Array([1]));
    admin = true;
    await adm({ id: 7, action: 'delete' });
    expect(await adm({ id: 7, action: 'purge', confirm: 7 })).toBe(200);
    expect(has(`ask-photos-raw/${OTHER}/x.jpg`)).toEqual([true]);
  });

  it('보관은 365일 — 남은 날 계산과 만료 정리', async () => {
    expect(ASK_DELETED_KEEP_DAYS).toBe(365);
    const now = new Date('2027-12-26T00:00:00Z');
    expect(keepDaysLeft('2027-12-26T00:00:00Z', now)).toBe(365);
    expect(keepDaysLeft('2026-12-27T00:00:00Z', now)).toBe(1);
    expect(keepDaysLeft('2026-12-25T00:00:00Z', now)).toBe(0);
    const gone = { status: 'hidden', deleted_by: 'author', deleted_prev_status: 'answered' };
    setup({ ...gone, deleted_at: '2026-12-25T00:00:00.000Z' }, [post({ id: 8, photos: [], ...gone, deleted_at: '2026-12-27T00:00:00.000Z' }), post({ id: 9, photos: [] })]);
    expect(await purgeExpiredPosts(sb(), 20, now)).toEqual({ purged: [7], failed: [] });
    expect(fake.tables.ask_posts.map((r) => r.id)).toEqual([8, 9]);
  });
});
