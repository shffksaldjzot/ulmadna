// ──────────────────────────────────────────────
// 물어보기 — 질문 목록 더 보기(GET) · 질문 올리기(POST)
//
// GET  /api/ask/posts?cursor=번호&category=말머리key&trade=도배&mine=1  (옛 kind=estimate|cost 도 동작)
//      → { items, next } (next = 다음 쪽 커서, 더 없으면 null)
//      mine=1 이면 로그인한 사람의 질문만(숨김 상태여도 내 글은 보인다. 삭제한 글은 안 보인다).
// POST /api/ask/posts  (로그인 + 닉네임 필요)
//      → 검사 · 하루 제한(전체 10개 선착순 + 회원당 1개) · 주소(slug) 만들기 · status=queued 로 저장 → { slug }
//      저장 뒤엔 집컴 답변기가 5분마다 새 글을 찾아 답을 쓴다(이 API는 답을 안 씀).
// 작성일: 2026년 10월 03일
// ──────────────────────────────────────────────
import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { currentUserId, fail } from '@/lib/ask/session';
import { adminOrNull, listPosts, getNickname, countToday, isMissingCategory, isMissingColumn, markNoCategoryColumn } from '@/lib/ask/server';
import { computeQuota, blockedMessage } from '@/lib/ask/quota';
import { LIMITS, TRADES, REGIONS, normalizeCategory, kindFromCategory, type AskKind, type AskCategory } from '@/lib/ask/constants';
import { makeSlug, kstDayStartIso, hasPhoneNumber } from '@/lib/ask/format';
// 답변 알림톡 신청(2026-12-22, 표·스위치가 없으면 조용히 꺼짐)
import { parseNotifyRequest, prepareSubscription, saveSubscription, supabaseNotifyStore } from '@/server/notify/askNotify';
// 통계 동의(2026-12-22, 내 견적서 비교) — 스위치가 꺼져 있으면 받지 않는다
import { statsConsentOn } from '@/lib/ask/report/consent';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const cursorRaw = url.searchParams.get('cursor');
  const cursor = cursorRaw && /^\d+$/.test(cursorRaw) ? Number(cursorRaw) : null;
  const kindRaw = url.searchParams.get('kind');
  const kind: AskKind | null = kindRaw === 'estimate' || kindRaw === 'cost' ? kindRaw : null;
  const category = normalizeCategory(url.searchParams.get('category')); // 말머리 필터(정본)
  const tradeRaw = url.searchParams.get('trade');
  const trade = tradeRaw && (TRADES as readonly string[]).includes(tradeRaw) ? tradeRaw : null;

  // 내 질문 보기 — 로그인 필수
  if (url.searchParams.get('mine') === '1') {
    const uid = await currentUserId();
    if (!uid) return fail(401, '로그인이 필요해요');
    const res = await listPosts({ cursor, userId: uid, limit: 50 });
    return NextResponse.json(res, { headers: { 'Cache-Control': 'private, no-store' } });
  }

  const res = await listPosts({ cursor, kind, category, trade });
  // 읽기 실패(연결 끊김 등)는 캐시하지 않는다 — 빈 목록이 60초 동안 박제되면 화면이 "질문이 없어요"로 보인다
  if (res.failed) {
    return NextResponse.json({ items: [], next: null, failed: true }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  // 공개 목록은 짧게(60초) 캐시해도 된다. 지난 응답 재사용(stale-while-revalidate)은 뺐다 — 삭제한 글이 60초 넘게 남지 않게(2026-12-26)
  return NextResponse.json(res, { headers: { 'Cache-Control': 'public, s-maxage=60' } });
}

/** 들어온 값 하나를 글자로 다듬기(앞뒤 공백 제거, 글자 아니면 빈 글자) */
function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

export async function POST(req: Request) {
  const uid = await currentUserId();
  if (!uid) return fail(401, '로그인이 필요해요');

  const sb = adminOrNull();
  if (!sb) return fail(503, '지금은 질문을 받을 수 없어요. 잠시 뒤 다시 시도해 주세요');

  let input: Record<string, unknown>;
  try {
    input = await req.json();
  } catch {
    return fail(400, '보낸 내용을 읽지 못했어요');
  }

  // ── 닉네임이 있어야 글을 쓸 수 있다(글에 이름이 박히므로) ──
  const nickname = await getNickname(uid);
  if (!nickname) return fail(409, '먼저 이름을 정해 주세요', { needNickname: true });

  // ── 값 검사 ──
  // 말머리(필수). 화면은 꼭 고르게 하고, 말머리 없이 옛 kind만 보내는 쪽(답변기·씨앗 스크립트)은 kind로 정한다.
  const category: AskCategory | null = normalizeCategory(input.category) ?? (input.kind === 'estimate' || input.kind === 'cost' ? input.kind : null);
  if (!category) return fail(400, '말머리를 골라 주세요', { field: 'category' });
  const kind: AskKind = kindFromCategory(category); // 옛 칸(check: estimate|cost) 호환용으로 같이 저장
  const title = str(input.title);
  const body = str(input.body);
  if (title.length < LIMITS.titleMin || title.length > LIMITS.titleMax) return fail(400, `제목은 ${LIMITS.titleMin}~${LIMITS.titleMax}자로 적어 주세요`);
  if (body.length > LIMITS.bodyMax) return fail(400, `설명은 ${LIMITS.bodyMax.toLocaleString()}자까지예요`);
  if (hasPhoneNumber(title) || hasPhoneNumber(body)) return fail(400, '전화번호는 적지 말아 주세요');

  const trades = Array.isArray(input.trades)
    ? Array.from(new Set((input.trades as unknown[]).filter((t): t is string => typeof t === 'string' && (TRADES as readonly string[]).includes(t))))
    : [];
  if (trades.length === 0) return fail(400, '공정을 하나 이상 골라 주세요');

  const pyeongNum = Number(input.pyeong);
  const pyeong = Number.isInteger(pyeongNum) && pyeongNum >= 5 && pyeongNum <= 200 ? pyeongNum : null;
  const typeCode = /^\d{2,3}[A-Za-z]?$/.test(str(input.type_code)) ? str(input.type_code) : null;
  const region = (REGIONS as readonly string[]).includes(str(input.region)) ? str(input.region) : null;
  const fromSlug = /^[0-9A-Za-z가-힣_-]{1,120}$/.test(str(input.from_slug)) ? str(input.from_slug) : null;

  // 사진 경로 — 반드시 "내 회원 번호/" 로 시작하는 경로만 받는다(남의 사진 경로 끼워 넣기 방지)
  const photoPaths = Array.isArray(input.photos)
    ? (input.photos as unknown[]).filter((p): p is string => typeof p === 'string' && p.startsWith(`${uid}/`) && !p.includes('..')).slice(0, LIMITS.photosMax)
    : [];
  if (kind === 'estimate' && photoPaths.length === 0) return fail(400, '견적서 사진을 한 장 이상 올려 주세요');
  const photos = photoPaths.map((raw) => ({ raw, masked: null }));
  // 견적 금액 숫자를 통계에 써도 되는지(켜기·끄기). 스위치가 꺼져 있으면 칸을 아예 안 보낸다(예전과 같음)
  const statsConsent = statsConsentOn() && typeof input.stats_consent === 'boolean' ? input.stats_consent : null;

  // ── 답변 알림 받기(선택) — 번호 형식·과다 사용 검사는 저장 전에. 기능이 꺼져 있으면 질문만 올린다 ──
  const notifyReq = parseNotifyRequest(input.notify);
  const notifyStore = notifyReq ? supabaseNotifyStore(sb) : null;
  const notifyPrep = notifyReq && notifyStore ? await prepareSubscription(notifyStore, uid, notifyReq) : null;
  if (notifyPrep && !notifyPrep.ok && !notifyPrep.off) return fail(notifyPrep.status, notifyPrep.message, { field: 'notify' });

  try {
    // ── 하루 제한(한국 날짜 기준 오늘 0시부터): 전체 10개 선착순 + 회원당 1개 ──
    // 계산 규칙은 lib/ask/quota.ts 한 곳(화면 안내 /api/ask/quota 와 같은 기준)
    const q = computeQuota(await countToday(kstDayStartIso(), uid));
    const blockedMsg = blockedMessage(q.blocked);
    if (blockedMsg) return fail(429, blockedMsg, { blocked: q.blocked });

    // ── 저장: 번호를 먼저 받아야 주소를 만들 수 있어서 임시 주소로 넣고 바로 바꾼다 ──
    const tmpSlug = `tmp-${crypto.randomUUID()}`;
    const row: Record<string, unknown> = {
        slug: tmpSlug,
        user_id: uid,
        nickname,
        kind,
        title,
        body,
        pyeong,
        type_code: typeCode,
        region,
        trades,
        photos,
        from_slug: fromSlug,
        status: 'queued',
        category,
    };
    if (statsConsent !== null) row.stats_consent = statsConsent;
    let { data: ins, error: iErr } = await sb.from('ask_posts').insert(row).select('id').single();
    // 말머리 칸(20261003_ask_category.sql)을 아직 안 만들었으면 category 없이 다시 넣는다(말머리는 kind로 남음)
    if (iErr && isMissingCategory(iErr)) {
      markNoCategoryColumn();
      delete row.category;
      ({ data: ins, error: iErr } = await sb.from('ask_posts').insert(row).select('id').single());
    }
    // 통계 동의 칸(20261222_ask_stats_consent.sql)이 아직 없을 때: 동의한 글은 칸 없이 넣고(예전과 같은 동작),
    // 동의하지 않은 글은 그 뜻을 지킬 수 없으니 올리지 않는다(스위치를 SQL 적용 뒤에 켜야 하는 까닭)
    if (iErr && statsConsent !== null && isMissingColumn(iErr, 'stats_consent')) {
      if (statsConsent === false) return fail(503, '지금은 올릴 수 없어요. 잠시 뒤 다시 시도해 주세요');
      delete row.stats_consent;
      ({ data: ins, error: iErr } = await sb.from('ask_posts').insert(row).select('id').single());
    }
    if (iErr || !ins) throw iErr ?? new Error('insert 실패');

    const slug = makeSlug(Number(ins.id), title);
    const { error: uErr } = await sb.from('ask_posts').update({ slug }).eq('id', ins.id);
    if (uErr) throw uErr;

    // 알림 신청 저장 — 실패해도 질문은 이미 올라갔다(화면엔 notify:false 로만 알려 줌)
    let notify: boolean | undefined;
    if (notifyPrep?.ok && notifyStore) notify = await saveSubscription(notifyStore, Number(ins.id), uid, notifyPrep.phone, notifyPrep.source);

    // 목록 화면을 바로 새로 그리게(60초 기다리지 않게)
    revalidatePath('/ask');
    return NextResponse.json({ slug, id: ins.id, ...(notify === undefined ? {} : { notify }) });
  } catch (e) {
    console.error('[ask][posts][POST]', e instanceof Error ? e.message : e);
    return fail(500, '질문을 올리지 못했어요. 잠시 뒤 다시 시도해 주세요');
  }
}
