// ──────────────────────────────────────────────
// 물어보기 — 글 보관 삭제 · 복구 · 완전 삭제 (서버 전용, 2026년 12월 26일)
//
// [무슨 기능인가]
//   보관 삭제: 사용자·검색에는 없는 글이 되지만 DB 줄과 사진은 남긴다(운영자가 복구할 수 있게).
//   복구     : 사진과 상태를 지우기 전으로 되돌린다.
//   완전 삭제: DB 줄·딸린 줄·사진을 전부 지운다. 이미 보관 삭제된 글만 할 수 있다.
//
// [삭제 표시] deleted_at 이 있으면 삭제된 글이고 status 는 늘 'hidden' 이다(DB 제약·장치가 강제, SQL 20261226).
//
// [사진] 공개 보관함은 주소만 알면 열리므로 비공개 보관함으로 옮긴다.
//   ask-photos/<경로>  ↔  ask-photos-raw/deleted/<글번호>/<경로>
//   photos 칸의 경로는 고치지 않는다 — 되돌릴 때 같은 자리로 돌려놓기만 하면 된다.
//
// [순서와 실패]
//   삭제: 글부터 가리고 → 사진을 옮긴다. 사진이 실패해도 글은 가려진 채로 두고 photos_archived_at 을 비워
//         둔다("아직 못 옮김"). 관리자 화면의 [사진 잠그기]와 답변기 재검증 때 다시 옮긴다.
//   복구: 사진부터 되돌리고 → 글을 보이게 한다. 사진이 실패하면 다시 잠그고 글은 삭제된 채로 둔다.
//   완전 삭제: 사진부터 지우고 → DB 줄. 줄을 먼저 지우면 개인정보 사진이 주인 없이 남기 때문이다.
// ──────────────────────────────────────────────
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ASK_DELETED_KEEP_DAYS, type AskPhoto } from '@/lib/ask/constants';

const PUBLIC_BUCKET = 'ask-photos';
const PRIVATE_BUCKET = 'ask-photos-raw';
const DAY_MS = 24 * 60 * 60 * 1000;

/** 삭제에 필요한 칸만 */
interface Row {
  id: number;
  user_id: string;
  status: 'queued' | 'answered' | 'hidden';
  photos: AskPhoto[] | null;
  deleted_at?: string | null; // SQL 적용 전이면 칸이 없다(undefined)
  deleted_prev_status?: string | null;
}

type Fail = { ok: false; code: 'not_found' | 'forbidden' | 'already' | 'not_deleted' | 'not_ready' | 'photo' | 'error' };
export type DeleteResult = { ok: true; photosLocked: boolean } | Fail;
export type SimpleResult = { ok: true } | Fail;

function warn(where: string, e: unknown) {
  const msg = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  console.warn(`[ask][${where}] ${msg}`);
}

async function readRow(sb: SupabaseClient, id: number): Promise<Row | null> {
  const { data, error } = await sb.from('ask_posts').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as Row | null) ?? null;
}

// ── 사진 옮기기 ─────────────────────────────

type Place = { bucket: string; path: string };
const publicPlace = (path: string): Place => ({ bucket: PUBLIC_BUCKET, path });
const archivePlace = (postId: number, path: string): Place => ({ bucket: PRIVATE_BUCKET, path: `deleted/${postId}/${path}` });

/** 폴더 안 파일 경로들 */
async function listDir(sb: SupabaseClient, bucket: string, dir: string): Promise<string[]> {
  const { data, error } = await sb.storage.from(bucket).list(dir, { limit: 1000 });
  if (error) throw error;
  return (data ?? []).map((f) => `${dir}/${f.name}`);
}

async function exists(sb: SupabaseClient, p: Place): Promise<boolean> {
  const cut = p.path.lastIndexOf('/');
  return (await listDir(sb, p.bucket, p.path.slice(0, cut))).includes(p.path);
}

/** 한 장 옮기기. 이미 옮겨져 있거나 양쪽 다 없으면 할 일이 없는 것으로 본다 */
async function moveFile(sb: SupabaseClient, from: Place, to: Place): Promise<void> {
  if (!(await exists(sb, from))) return;
  // 양쪽에 다 있으면 원래 자리 것만 지운다. 옮긴 자리를 지우고 다시 옮기면, 연타로 두 요청이 겹칠 때 사진을 잃을 수 있다
  if (await exists(sb, to)) {
    const { error } = await sb.storage.from(from.bucket).remove([from.path]);
    if (error) throw error;
    return;
  }
  const { error } = await sb.storage.from(from.bucket).move(from.path, to.path, { destinationBucket: to.bucket });
  // 연타로 다른 요청이 먼저 옮겼으면 오류가 나지만 결과는 맞다 → 원래 자리에 남아 있을 때만 실패
  if (error && (await exists(sb, from))) throw error;
}

/**
 * 이 글의 가린 사진 경로 전부 — photos 칸에 적힌 것 + 폴더에 실제로 있는 것.
 * 답변기가 사진을 올리고 photos 칸에 적기 전에 멈춘 경우까지 잡는다.
 */
async function maskedPaths(sb: SupabaseClient, row: Row): Promise<string[]> {
  const dir = `masked/${row.id}`;
  const prefix = `deleted/${row.id}/`;
  const [open, kept] = await Promise.all([listDir(sb, PUBLIC_BUCKET, dir), listDir(sb, PRIVATE_BUCKET, prefix + dir)]);
  const written = (row.photos ?? []).map((p) => p?.masked).filter((p): p is string => !!p);
  return [...new Set([...written, ...open, ...kept.map((p) => p.slice(prefix.length))])];
}

async function lockFiles(sb: SupabaseClient, row: Row): Promise<void> {
  for (const p of await maskedPaths(sb, row)) await moveFile(sb, publicPlace(p), archivePlace(row.id, p));
}
async function unlockFiles(sb: SupabaseClient, row: Row): Promise<void> {
  for (const p of await maskedPaths(sb, row)) await moveFile(sb, archivePlace(row.id, p), publicPlace(p));
}

/** 삭제된 글의 공개 사진을 비공개로 옮긴다. 몇 번을 불러도 결과가 같다. 다 옮겼으면 true */
export async function lockDeletedPhotos(sb: SupabaseClient, postId: number): Promise<boolean> {
  try {
    const row = await readRow(sb, postId);
    if (!row?.deleted_at) return false;
    await lockFiles(sb, row);
    const { data, error } = await sb
      .from('ask_posts')
      .update({ photos_archived_at: new Date().toISOString() })
      .eq('id', postId)
      .eq('deleted_at', row.deleted_at)
      .select('id');
    if (error) throw error;
    if (!data?.length) {
      // 옮기는 사이 글이 복구됐다 → 사진도 공개 자리로
      const now = await readRow(sb, postId);
      if (now && !now.deleted_at) await unlockFiles(sb, now);
      return false;
    }
    return true;
  } catch (e) {
    warn(`photo-lock ${postId}`, e);
    return false;
  }
}

/**
 * 못 옮긴 사진이 남은 삭제 글을 다시 처리(몇 건씩).
 * 방금 바뀐 글은 다른 요청이 옮기는 중일 수 있어 10분 지난 것만 본다.
 */
export async function retryPendingPhotos(sb: SupabaseClient, limit = 5, now = new Date()): Promise<void> {
  try {
    const { data, error } = await sb
      .from('ask_posts')
      .select('id')
      .not('deleted_at', 'is', null)
      .is('photos_archived_at', null)
      .lt('updated_at', new Date(now.getTime() - 10 * 60 * 1000).toISOString())
      .limit(limit);
    if (error) throw error;
    for (const r of (data ?? []) as { id: number }[]) await lockDeletedPhotos(sb, Number(r.id));
  } catch (e) {
    warn('photo-retry', e);
  }
}

// ── 보관 삭제 ─────────────────────────────

/** who: 글쓴이면 세션 회원 번호(본인 글인지 여기서 검사), 관리자면 'admin' 표시 */
export async function softDeletePost(sb: SupabaseClient, postId: number, who: { userId: string } | { admin: true }): Promise<DeleteResult> {
  try {
    const row = await readRow(sb, postId);
    if (!row) return { ok: false, code: 'not_found' };
    if ('userId' in who && row.user_id !== who.userId) {
      // 남의 글이 "지워진 글"이라는 사실은 알려 주지 않는다
      return { ok: false, code: row.deleted_at ? 'not_found' : 'forbidden' };
    }
    if (row.deleted_at) return { ok: false, code: 'already' };
    if (row.deleted_at === undefined) return { ok: false, code: 'not_ready' }; // SQL 적용 전

    // 읽은 뒤 상태가 바뀌었으면(답이 막 달림) 새 상태로 한 번 더 — 지우기 전 상태를 틀리게 적지 않게
    let status = row.status;
    for (let i = 0; i < 3; i++) {
      let q = sb
        .from('ask_posts')
        .update({
          status: 'hidden',
          deleted_at: new Date().toISOString(),
          deleted_by: 'admin' in who ? 'admin' : 'author',
          deleted_prev_status: status,
          photos_archived_at: null,
        })
        .eq('id', postId)
        .eq('status', status)
        .is('deleted_at', null); // 연타: 한 요청만 통과
      if ('userId' in who) q = q.eq('user_id', who.userId);
      const { data, error } = await q.select('id');
      if (error) throw error;
      if (data?.length) {
        // 실패하면 바로 한 번 더. 그래도 안 되면 "아직 못 옮김"으로 남는다
        const photosLocked = (await lockDeletedPhotos(sb, postId)) || (await lockDeletedPhotos(sb, postId));
        console.info(`[ask][delete] 글 ${postId} 보관 삭제 · ${'admin' in who ? '관리자' : '글쓴이'} · 사진 ${photosLocked ? '잠금' : '못 옮김'}`);
        return { ok: true, photosLocked };
      }
      const again = await readRow(sb, postId);
      if (!again) return { ok: false, code: 'not_found' };
      if (again.deleted_at) return { ok: false, code: 'already' };
      status = again.status;
    }
    return { ok: false, code: 'error' };
  } catch (e) {
    warn(`delete ${postId}`, e);
    return { ok: false, code: 'error' };
  }
}

// ── 복구 ─────────────────────────────

export async function restorePost(sb: SupabaseClient, postId: number): Promise<SimpleResult> {
  try {
    const row = await readRow(sb, postId);
    if (!row) return { ok: false, code: 'not_found' };
    if (!row.deleted_at) return { ok: false, code: 'not_deleted' };

    // 여기서 멈춰도 "아직 못 옮김"으로 보여 다시 잠글 수 있게 먼저 표시한다
    const mark = await sb.from('ask_posts').update({ photos_archived_at: null }).eq('id', postId).eq('deleted_at', row.deleted_at);
    if (mark.error) throw mark.error;
    try {
      await unlockFiles(sb, row);
    } catch (e) {
      warn(`restore-photo ${postId}`, e);
      await lockDeletedPhotos(sb, postId);
      return { ok: false, code: 'photo' };
    }

    // 지우기 전이 '대기'였어도 그 사이 답이 달렸으면 '답변됨'
    let status = row.deleted_prev_status ?? 'queued';
    if (status !== 'hidden') {
      const a = await sb.from('ask_answers').select('id').eq('post_id', postId).limit(1);
      if (a.error) {
        await lockDeletedPhotos(sb, postId);
        throw a.error;
      }
      status = a.data?.length ? 'answered' : 'queued';
    }
    const { data, error } = await sb
      .from('ask_posts')
      .update({ status, deleted_at: null, deleted_by: null, deleted_prev_status: null, photos_archived_at: null })
      .eq('id', postId)
      .eq('deleted_at', row.deleted_at)
      .select('id');
    if (error || !data?.length) {
      const now = await readRow(sb, postId);
      if (now && !now.deleted_at) return { ok: true }; // 연타: 다른 요청이 먼저 복구함
      await lockDeletedPhotos(sb, postId);
      if (error) throw error;
      return { ok: false, code: 'error' };
    }
    console.info(`[ask][restore] 글 ${postId} 복구 → ${status}`);
    return { ok: true };
  } catch (e) {
    warn(`restore ${postId}`, e);
    return { ok: false, code: 'error' };
  }
}

// ── 완전 삭제 ─────────────────────────────

/** 되돌릴 수 없다. 보관 삭제된 글만 받는다 */
export async function purgePost(sb: SupabaseClient, postId: number): Promise<SimpleResult> {
  try {
    const row = await readRow(sb, postId);
    if (!row) return { ok: false, code: 'not_found' };
    if (!row.deleted_at) return { ok: false, code: 'not_deleted' };

    // 1) 사진: 가린 사본(공개·보관 자리 모두) + 원본(글쓴이 폴더 안 것만)
    const masked = await maskedPaths(sb, row);
    const raws = (row.photos ?? []).map((p) => p?.raw).filter((p): p is string => !!p && p.startsWith(`${row.user_id}/`));
    const jobs: [string, string[]][] = [
      [PUBLIC_BUCKET, masked],
      [PRIVATE_BUCKET, [...masked.map((p) => archivePlace(postId, p).path), ...raws]],
    ];
    for (const [bucket, paths] of jobs) {
      if (!paths.length) continue;
      const { error } = await sb.storage.from(bucket).remove(paths);
      if (error) {
        warn(`purge-photo ${postId}`, error);
        return { ok: false, code: 'photo' };
      }
    }

    // 2) 알림 발송 기록은 글과 이어진 열쇠가 없어 따로 지운다(표가 없는 곳에서는 넘어감)
    const log = await sb.from('ask_notify_log').delete().eq('post_id', postId);
    if (log.error && !/does not exist|Could not find/i.test(log.error.message ?? '')) throw log.error;

    // 3) 글 줄 — 답변·평가·댓글·신고·알림 신청은 DB 가 함께 지운다(on delete cascade)
    const { data, error } = await sb.from('ask_posts').delete().eq('id', postId).eq('deleted_at', row.deleted_at).select('id');
    if (error) throw error;
    if (!data?.length) return { ok: false, code: 'error' };
    console.info(`[ask][purge] 글 ${postId} 완전 삭제`);
    return { ok: true };
  } catch (e) {
    warn(`purge ${postId}`, e);
    return { ok: false, code: 'error' };
  }
}

/** 보관 만료까지 남은 날(지났으면 0) */
export function keepDaysLeft(deletedAt: string, now = new Date()): number {
  const until = Date.parse(deletedAt) + ASK_DELETED_KEEP_DAYS * DAY_MS;
  return Math.max(0, Math.ceil((until - now.getTime()) / DAY_MS));
}

/**
 * 보관 기간이 지난 글을 완전 삭제(오래된 것부터 limit 건).
 * 아직 어디에서도 부르지 않는다 — 자동 실행은 운영자 결정 뒤에 잇는다.
 */
export async function purgeExpiredPosts(sb: SupabaseClient, limit = 20, now = new Date()): Promise<{ purged: number[]; failed: number[] }> {
  const out = { purged: [] as number[], failed: [] as number[] };
  const { data, error } = await sb
    .from('ask_posts')
    .select('id')
    .not('deleted_at', 'is', null)
    .lt('deleted_at', new Date(now.getTime() - ASK_DELETED_KEEP_DAYS * DAY_MS).toISOString())
    .order('deleted_at', { ascending: true })
    .limit(limit);
  if (error) {
    warn('purge-expired', error);
    return out;
  }
  for (const r of (data ?? []) as { id: number }[]) {
    const id = Number(r.id);
    out[(await purgePost(sb, id)).ok ? 'purged' : 'failed'].push(id);
  }
  return out;
}
