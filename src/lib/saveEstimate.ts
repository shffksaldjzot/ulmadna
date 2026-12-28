/**
 * "내 견적서"에 저장하기 — 화면 쪽 공용 함수(홈 계산기·도배·바닥재가 같이 쓴다) · 2026-12-28
 *
 *  - postEstimate: 저장 요청. 한도(10개)가 찼으면 무엇이 지워지는지 먼저 물어보고, 그러라고 할 때만 바꿔 저장한다.
 *  - 이어서 저장: 로그인하러 가기 전에 적어 둔 제목·조건을 돌아온 화면이 꺼내 쓴다(이 탭에서만, 30분).
 */

export type SaveResult = { status: 'saved'; id: string } | { status: 'login' | 'cancelled' | 'failed' };

/** 서버가 "한도가 찼다"(409)고 할 때 같이 주는 가장 오래된 견적 */
interface Oldest {
  id: string;
  title: string;
  created_at: string;
}

const dateKo = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}년 ${String(d.getMonth() + 1).padStart(2, '0')}월 ${String(d.getDate()).padStart(2, '0')}일`;
};

export async function postEstimate(
  body: { title: string; input: unknown; output: unknown },
  ask: (message: string) => boolean = (m) => window.confirm(m),
): Promise<SaveResult> {
  const send = (replaceId?: string) =>
    fetch('/api/estimates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(replaceId ? { ...body, replaceId } : body),
    });
  try {
    let res = await send();
    if (res.status === 409) {
      const { oldest, max } = (await res.json()) as { oldest: Oldest; max: number };
      if (!ask(`저장은 ${max}개까지예요.\n가장 오래된 "${oldest.title}"(${dateKo(oldest.created_at)})을 지우고 저장할까요?`)) return { status: 'cancelled' };
      res = await send(oldest.id);
    }
    if (res.status === 401) return { status: 'login' };
    const row = res.ok ? await res.json() : null;
    return row?.id ? { status: 'saved', id: String(row.id) } : { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
}

// ─── 로그인하고 돌아와서 이어 저장하기 ───

const PENDING_KEY = 'home:save-after-login';
/** 로그인을 그만두고 한참 뒤에 다시 들어온 사람 것을 갑자기 저장하지 않게 */
const PENDING_MS = 30 * 60 * 1000;

export interface PendingSave {
  title: string;
  /** 저장하려던 조건(공유 주소와 같은 글자) — 돌아온 화면의 조건이 이것과 같을 때만 이어서 저장한다 */
  query: string;
  at: number;
}

export function putPendingSave(title: string, query: string, now = Date.now()) {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ title, query, at: now } satisfies PendingSave));
  } catch {
    // 저장소를 못 쓰면 돌아와서 한 번 더 누르면 된다(조건은 주소에 담겨 있다)
  }
}

/** 적어 둔 것을 꺼내고 지운다(한 번만 쓴다). 조건이 다르거나 오래됐으면 null */
export function takePendingSave(query: string, now = Date.now()): PendingSave | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_KEY);
    const p = JSON.parse(raw) as PendingSave;
    return typeof p.title === 'string' && p.query === query && now - p.at < PENDING_MS ? p : null;
  } catch {
    return null;
  }
}
