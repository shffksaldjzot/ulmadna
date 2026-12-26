// ─────────────────────────────────────────────────────────────
// 광고주 카드 결제 흐름 (서버 전용) — 2026년 10월 31일
//
// [흐름]
//   1) 준비(prepare): 자리·지역·배너·금액을 서버가 검사하고 partner_payments 에 'ready' 한 줄을 넣는다.
//      금액은 서버가 SLOT_INFO 로 계산한다(브라우저가 보낸 금액은 쓰지 않음).
//   2) 브라우저가 포트원 결제창을 연다(@portone/browser-sdk, PortOne.requestPayment).
//   3) 확인(finalize): 포트원 API 로 결제 상태(PAID)·금액(amount.total)을 다시 확인한 뒤
//      - 새 광고면 ad_orders 에 주문을 만든다(카드·결제 완료·배너 검토 중)
//      - 연장이면 그 주문의 마지막 날을 30일 × 단위만큼 늘린다
//      결제 확인 API 와 웹훅이 동시에 와도 한 번만 처리되게, 'ready' → 'paid' 바꾸기에 성공한 쪽만 진행한다.
//   (오픈 기념 첫 광고주 무료로 합계가 0원이면 2)·3)을 건너뛰고 준비 단계에서 바로 주문(검토 상태)을 만든다)
//   제작 대행 주문은 주문이 만들어지는 그 자리에서 배너를 자동으로 그려 붙인다(2026년 11월 24일, server/banner/bannerAuto.ts)
//   4) 환불(refund): 관리자가 반려하면 포트원 결제 취소 → 기록 'refunded' → 주문 중지.
// ─────────────────────────────────────────────────────────────
import { cleanStyleKey } from '@/lib/ads/bannerStyles';
import 'server-only';
import crypto from 'crypto';
import { adminOrNull } from '@/lib/ask/server';
import { AD_PROCESS_GROUPS, SLOT_INFO, addDaysStr, calcOrder, checkBanner, fromDbSlot, normalizeClickUrl, kstToday, toDbSlot, UNIT_DAYS, type SlotKind } from '@/lib/ads/pricing';
import { BRIEF_MAX, EXTEND_TOO_EARLY, PARTNER_SLOTS, PARTNER_UNITS, badgeOf, briefProblem, canManage, cleanBrief, cleanPhone, extendSpanOk, imageKind, isPartnerRegion, newPaymentId, orderStartDay, quote, quoteNew, regionName } from '@/lib/partner/rules';
import { cancelPayment, cancelPaymentResult, fetchPayment, payConfig } from './portone';
import { BUCKET, firstFreeInfo, myOrder } from './store';
import type { AutoResult } from '@/server/banner/bannerAuto';

/**
 * 배너 자동 제작 부르기 — 그리기 코드(next/og·sharp·글꼴)는 필요할 때만 불러온다(2026년 11월 24일 검사 L11).
 *   pay.ts 는 환불·결제 실패 기록 같은 그리기와 무관한 경로도 불러 쓰므로, 맨 위에서 불러오면 그 함수들까지 무거워진다.
 */
async function ensureAutoBanner(orderId: number): Promise<AutoResult> {
  const m = await import('@/server/banner/bannerAuto');
  return m.ensureAutoBanner(orderId);
}

type Res<T> = { ok: true; data: T } | { ok: false; error: string };

/** 결제창을 여는 데 필요한 값 */
export interface Prepared {
  /** true 면 결제창 없이 주문이 바로 만들어졌다(오픈 기념 첫 달 무료로 합계 0원, 2026-10-30) */
  free?: boolean;
  /** 무료 신청으로 바로 만든 주문 번호(완료 안내용, 2026-10-30) */
  orderId?: number;
  paymentId: string;
  orderName: string;
  total: number;
}

/**
 * 자리 비었는지(DB 함수 ads_slot_available). 확인 실패면 null
 *   화면 자리 종류(AD-T 포함)를 받아 DB 저장 방식(toDbSlot)으로 바꿔 묻는다.
 */
async function slotFree(kind: SlotKind, sido: string, process: string | null, from: string, to: string, exclude?: number): Promise<boolean | null> {
  const sb = adminOrNull();
  if (!sb) return null;
  const db = toDbSlot(kind, process);
  const { data, error } = await sb.rpc('ads_slot_available', {
    p_kind: db.slot_kind, p_sido: sido, p_process: db.process, p_from: from, p_to: to, p_exclude: exclude ?? null,
  });
  if (error) return null;
  return data !== false;
}

/** 주문 이름(결제창·카드 명세에 보임). 제작 대행을 맡기면 끝에 "(배너 제작 포함)"을 붙인다(2026년 11월 24일: 무료 포함) */
function orderNameOf(kind: SlotKind, sido: string, process: string | null, units: number, extend = false, design = false): string {
  const p = process ? ` ${process}` : '';
  return `얼마드나 광고 ${SLOT_INFO[kind].name}${p} ${regionName(sido)} ${units * UNIT_DAYS}일${extend ? ' 연장' : ''}${design ? ' (배너 제작 포함)' : ''}`;
}

/** 제작 대행 로고 용량 한도(보관함 ad-banners 한도 1MB 와 같음) */
const LOGO_MAX = 1024 * 1024;

/** 새 광고 결제 준비 */
export async function prepareNew(advertiserId: number, input: {
  kind: unknown; sido: unknown; process: unknown; units: unknown; clickUrl: unknown; phone: unknown;
  file: { bytes: Uint8Array; type: string } | null;
  /** 배너 제작 대행(2026-10-29): 있으면 그림 대신 업체 소개·강조 문구·로고(선택)를 받는다 */
  design?: { intro: unknown; headline: unknown; mood?: unknown; style?: unknown; logo: { bytes: Uint8Array; type: string } | null } | null;
}, partnerName = ''): Promise<Res<Prepared>> {
  const payReady = payConfig().ready; // 합계 0원(첫 달 무료)이면 결제 설정 없이도 신청된다 — 아래 q.total 판정 뒤에 확인
  const kind = input.kind as SlotKind;
  if (!PARTNER_SLOTS.includes(kind)) return { ok: false, error: '자리를 골라 주세요' };
  if (!isPartnerRegion(input.sido)) return { ok: false, error: '지역을 골라 주세요' };
  const sido = input.sido;
  const process = kind === 'AD-P' && typeof input.process === 'string' && AD_PROCESS_GROUPS.includes(input.process) ? input.process : null;
  if (kind === 'AD-P' && !process) return { ok: false, error: '공정을 골라 주세요' };
  const units = Number(input.units);
  if (!(PARTNER_UNITS as readonly number[]).includes(units)) return { ok: false, error: '기간을 골라 주세요' };
  // 클릭 주소는 화면과 같은 함수로 정리(https:// 자동 붙임)해 저장
  //   홈페이지가 없으면 빈 값 = 전화로 연결(2026-10-30). 적었는데 형태가 틀리면 막는다
  const urlRaw = typeof input.clickUrl === 'string' ? input.clickUrl.trim() : '';
  const clickUrl = urlRaw ? normalizeClickUrl(urlRaw) : null;
  if (urlRaw && !clickUrl) return { ok: false, error: '연결 주소를 주소 형태로 적어 주세요(예: www.내가게.com)' };
  if (!clickUrl && !cleanPhone(input.phone)) return { ok: false, error: '전화로 연결하려면 전화번호가 필요해요' };
  // 제작 대행이면 그림 대신 입력 내용을 검사, 직접 올리기면 배너 규격 검사
  const design = input.design ?? null;
  const intro = design ? cleanBrief(design.intro, BRIEF_MAX.intro) : '';
  const headline = design ? cleanBrief(design.headline, BRIEF_MAX.headline) : '';
  const mood = design ? cleanBrief(design.mood, BRIEF_MAX.mood) : ''; // 원하는 느낌(선택)
  const style = design ? cleanStyleKey(design.style) : ''; // 견본 스타일 열쇠(안 고르면 빈 값 = 맡김)
  if (design) {
    const bp = briefProblem(intro, headline);
    if (bp) return { ok: false, error: bp };
    if (design.logo && (design.logo.bytes.length > LOGO_MAX || !imageKind(design.logo.bytes))) {
      return { ok: false, error: '로고는 1MB 이하 PNG/JPG 만 올릴 수 있어요' };
    }
  } else {
    if (!input.file) return { ok: false, error: '배너 그림을 올려 주세요' };
    const why = checkBanner(kind, input.file.bytes);
    if (why) return { ok: false, error: why };
  }

  const today = kstToday();
  const c = calcOrder(kind, today, units, null, sido);
  const free = await slotFree(kind, sido, process, today, c.endDate);
  if (free === null) return { ok: false, error: '지금은 신청을 받을 수 없어요(준비 중)' };
  if (!free) return { ok: false, error: '이 지역은 자리가 다 찼어요' };

  const sb = adminOrNull();
  if (!sb) return { ok: false, error: '지금은 신청을 받을 수 없어요(준비 중)' };
  // (2026년 11월 24일) 배너 제작은 광고에 무료 포함 — 제작 대행 첫 회 무료 판정(designFirstFree)이 필요 없어졌다

  // 그림(배너 또는 로고)은 결제 전에 보관함에 먼저 둔다(결제가 끝나면 주문에 이 경로를 그대로 적는다)
  const upload = async (file: { bytes: Uint8Array; type: string }, prefix: string): Promise<string | null> => {
    const ext = imageKind(file.bytes) === 'png' ? 'png' : 'jpg';
    const path = `partner/${advertiserId}/${prefix}${Date.now()}.${ext}`;
    const up = await sb.storage.from(BUCKET).upload(path, file.bytes, { contentType: ext === 'png' ? 'image/png' : 'image/jpeg', upsert: false });
    return up.error ? null : path;
  };
  let path: string | null = null;
  let logoPath: string | null = null;
  if (design) {
    if (design.logo) {
      logoPath = await upload(design.logo, 'logo-');
      if (!logoPath) return { ok: false, error: '로고를 올리지 못했어요' };
    }
  } else if (input.file) {
    path = await upload(input.file, '');
    if (!path) return { ok: false, error: '그림을 올리지 못했어요' };
  }

  // 금액: 광고비 → 부가세 → 합계. 서버가 다시 계산한다(배너 제작은 무료 포함이라 더하지 않음, 2026년 11월 24일)
  // 오픈 기념 첫 광고주 무료 — 이것도 서버가 DB 로 판정(남은 곳 있음 + 이 광고주의 첫 주문)
  const promo = await firstFreeInfo(advertiserId);
  if (promo === null) return { ok: false, error: '지금은 신청을 받을 수 없어요(준비 중)' };
  const q = quoteNew(kind, units, !!design, sido, promo.eligible);
  if (q.total > 0 && !payReady) return { ok: false, error: '결제 준비 중이에요' };
  const paymentId = newPaymentId(crypto.randomUUID());
  const phone = cleanPhone(input.phone) || null;
  const db = toDbSlot(kind, process); // AD-T 는 AD-P + '토탈 인테리어' 로 적는다

  // 합계 0원: 결제창 없이 바로 주문 생성(검토 상태). 결제한 광고주로 세어져 무료 3곳 한도에 반영된다
  if (q.total === 0) {
    const nowIso = new Date().toISOString();
    const { data: freeOrd, error: oe } = await sb.from('ad_orders').insert({
      advertiser_id: advertiserId, slot_kind: db.slot_kind, sido, process: db.process,
      start_date: today, end_date: c.endDate, units: q.units, amount: 0, vat: 0,
      pay_method: 'card', pay_status: 'paid', paid_at: nowIso, pay_ref: `promo-${paymentId}`, run_status: 'review',
      banner_path: path, click_url: clickUrl, phone, note: '오픈 기념 첫 달 무료',
      ...(design ? { design_requested: true, design_fee: 0, design_brief: { name: partnerName.slice(0, 80), phone, intro, headline, mood, style, logo_path: logoPath } } : {}),
    }).select('id').single();
    if (oe) return { ok: false, error: '지금은 신청을 받을 수 없어요(준비 중)' };
    // 제작 대행이면 신청이 확정된 지금 바로 배너를 그려 붙인다(2026년 11월 24일). 실패해도 신청은 그대로 성공
    if (design && freeOrd) await ensureAutoBanner(Number(freeOrd.id));
    return { ok: true, data: { free: true, orderId: freeOrd ? Number(freeOrd.id) : undefined, paymentId, orderName: orderNameOf(kind, sido, process, units, false, !!design), total: 0 } };
  }
  const { error } = await sb.from('partner_payments').insert({
    payment_id: paymentId, advertiser_id: advertiserId, kind: 'new', slot_kind: db.slot_kind, sido, process: db.process,
    units: q.units, amount: q.amount, vat: q.vat, total: q.total, banner_path: path, click_url: clickUrl, phone,
    // 제작 대행 칸은 맡겼을 때만 적는다(SQL 20261101 실행 전에도 직접 올리기 결제는 그대로 되게)
    ...(design
      ? {
          design_requested: true,
          design_fee: 0, // 무료 포함 — 칸은 남겨 두고 0 으로 적는다(2026년 11월 24일)
          design_brief: { name: partnerName.slice(0, 80), phone, intro, headline, mood, style, logo_path: logoPath },
        }
      : {}),
  });
  if (error) return { ok: false, error: '지금은 신청을 받을 수 없어요(준비 중)' };
  return { ok: true, data: { paymentId, orderName: orderNameOf(kind, sido, process, units, false, !!design), total: q.total } };
}

/** 30일 연장 결제 준비(내 주문, 아직 안 끝난 주문만) */
export async function prepareExtend(advertiserId: number, orderId: number): Promise<Res<Prepared>> {
  if (!payConfig().ready) return { ok: false, error: '결제 준비 중이에요' };
  const o = await myOrder(advertiserId, orderId);
  if (!o) return { ok: false, error: '광고를 찾지 못했어요' };
  const today = kstToday();
  const b = badgeOf(o, today);
  if (!canManage(b) || b === 'expired') return { ok: false, error: '연장할 수 없는 광고예요' };
  // 연장 결제일(오늘)부터 새 마지막 날까지 90일을 넘으면 막는다(2026년 11월 24일 형아 결정, 결제사 90일 조건)
  if (!extendSpanOk(o.end_date, today)) return { ok: false, error: EXTEND_TOO_EARLY };
  const from = addDaysStr(o.end_date, 1);
  const to = addDaysStr(o.end_date, UNIT_DAYS);
  const free = await slotFree(o.slot_kind, o.sido, o.process, from, to, o.id);
  if (free === null) return { ok: false, error: '지금은 연장을 받을 수 없어요(준비 중)' };
  if (!free) return { ok: false, error: '다음 30일은 자리가 다 찼어요' };
  const sb = adminOrNull();
  if (!sb) return { ok: false, error: '지금은 연장을 받을 수 없어요(준비 중)' };
  const q = quote(o.slot_kind, 1, o.sido);
  const paymentId = newPaymentId(crypto.randomUUID());
  const db = toDbSlot(o.slot_kind, o.process);
  const { error } = await sb.from('partner_payments').insert({
    payment_id: paymentId, advertiser_id: advertiserId, kind: 'extend', order_id: o.id, slot_kind: db.slot_kind,
    sido: o.sido, process: db.process, units: 1, amount: q.amount, vat: q.vat, total: q.total,
  });
  if (error) return { ok: false, error: '지금은 연장을 받을 수 없어요(준비 중)' };
  return { ok: true, data: { paymentId, orderName: orderNameOf(o.slot_kind, o.sido, o.process, 1, true), total: q.total } };
}

/**
 * 결제 확인(결제 확인 API·웹훅 공용).
 *   advertiserId 가 있으면 그 업체 결제만(브라우저 확인), null 이면 업체 제한 없음(웹훅).
 *   돌려주는 값: done(처리 끝·이미 끝남) / wait(아직 결제 전) / 오류 문구
 */
export async function finalizePayment(paymentId: string, advertiserId: number | null): Promise<Res<'done' | 'wait'>> {
  const sb = adminOrNull();
  if (!sb) return { ok: false, error: '준비 중이에요' };
  const { data: row } = await sb.from('partner_payments').select('*').eq('payment_id', paymentId).maybeSingle();
  if (!row || (advertiserId != null && Number(row.advertiser_id) !== advertiserId)) return { ok: false, error: '결제를 찾지 못했어요' };
  if (row.status === 'paid') {
    // 이미 처리된 결제 — 앞 처리에서 배너 그리기가 시간 초과 등으로 빠졌으면 이번에 한 번 더 시도(그려져 있으면 아무 일 없음)
    //   웹훅 재시도(advertiserId 없음)일 때만 — 광고주 브라우저가 결제 확인을 부를 때마다 다시 그리지 않게(검사 L4)
    if (advertiserId == null && row.kind === 'new' && row.design_requested && row.order_id) await ensureAutoBanner(Number(row.order_id));
    return { ok: true, data: 'done' };
  }
  if (row.status !== 'ready') return { ok: false, error: '처리할 수 없는 결제예요' };

  // 포트원에 직접 다시 물어본다(브라우저·웹훅 내용은 믿지 않음)
  const p = await fetchPayment(paymentId);
  if (!p) return { ok: false, error: '결제 확인에 실패했어요. 잠시 뒤 결제 기록을 확인해 주세요' };
  if (p.status !== 'PAID') {
    if (p.status === 'FAILED' || p.status === 'CANCELLED') {
      await sb.from('partner_payments').update({ status: 'failed', fail_reason: (p.failReason || p.status).slice(0, 300) }).eq('payment_id', paymentId).eq('status', 'ready');
      return { ok: false, error: '결제가 완료되지 않았어요' };
    }
    return { ok: true, data: 'wait' };
  }
  // 금액이 다르면(위조 의심) 취소하고 실패 처리
  if (p.total !== Number(row.total)) {
    await cancelPayment(paymentId, '결제 금액 불일치');
    await sb.from('partner_payments').update({ status: 'failed', fail_reason: 'amount_mismatch' }).eq('payment_id', paymentId).eq('status', 'ready');
    return { ok: false, error: '결제 금액이 달라 취소했어요' };
  }

  // 'ready' → 'paid' 를 먼저 잡는다. 여기서 바뀐 줄이 없으면 다른 요청이 이미 처리한 것
  const nowIso = new Date().toISOString();
  const { data: claimed } = await sb
    .from('partner_payments')
    .update({ status: 'paid', paid_at: nowIso })
    .eq('payment_id', paymentId)
    .eq('status', 'ready')
    .select('payment_id');
  if (!claimed?.length) return { ok: true, data: 'done' };

  // 결제 기록은 DB 저장 방식 → 화면 자리 종류(AD-T 가격·기간 계산용)
  const kind = fromDbSlot(String(row.slot_kind), row.process as string | null);
  const screenProcess = kind === 'AD-T' ? null : (row.process as string | null);
  const units = Number(row.units);
  if (row.kind === 'new') {
    // 시작일 = 결제한 날(포트원 paidAt 의 한국 날짜). 처리가 늦어져도 끝나는 날이 결제일 기준에서 밀리지 않는다(2026년 11월 24일)
    const today = orderStartDay(p.paidAt);
    const c = calcOrder(kind, today, units, null, String(row.sido));
    // 결제하는 사이 자리가 찼으면 바로 카드 취소
    const free = await slotFree(kind, row.sido, screenProcess, today, c.endDate);
    if (free === false) {
      const ok = await cancelPayment(paymentId, '광고 자리 마감');
      await sb.from('partner_payments').update({ status: ok ? 'refunded' : 'paid', refunded_at: ok ? nowIso : null, fail_reason: 'slot_full' }).eq('payment_id', paymentId);
      return { ok: false, error: ok ? '방금 자리가 다 차서 카드 결제를 취소했어요' : '자리가 다 찼어요. 환불은 따로 처리해 드릴게요' };
    }
    const { data: ord, error } = await sb
      .from('ad_orders')
      .insert({
        advertiser_id: Number(row.advertiser_id), slot_kind: row.slot_kind, sido: row.sido, process: row.process, // 결제 기록에 이미 DB 저장 방식으로 들어 있음
        start_date: today, end_date: c.endDate, units: Number(row.units), amount: Number(row.amount), vat: Number(row.vat),
        pay_method: 'card', pay_status: 'paid', paid_at: nowIso, pay_ref: paymentId, run_status: 'review',
        banner_path: row.banner_path, click_url: row.click_url, phone: row.phone,
        // 제작 대행(2026-10-29): 결제 기록에 있으면 주문으로 그대로 옮긴다(배너 없이 검토 상태 = '배너 제작 중')
        ...(row.design_requested ? { design_requested: true, design_brief: row.design_brief ?? null, design_fee: Number(row.design_fee ?? 0) } : {}),
      })
      .select('id')
      .single();
    if (error || !ord) {
      // 돈은 받았는데 주문을 못 만든 경우 — 기록에 남겨 관리자가 처리
      await sb.from('partner_payments').update({ fail_reason: 'order_insert_failed' }).eq('payment_id', paymentId);
      return { ok: false, error: '결제는 됐지만 광고 등록에 실패했어요. 곧 연락드릴게요' };
    }
    await sb.from('partner_payments').update({ order_id: Number(ord.id) }).eq('payment_id', paymentId);
    // 제작 대행: 결제가 확정된 이 처리 안에서 바로 배너를 그려 붙인다(2026년 11월 24일, 결제사 90일 조건).
    //   검토(review) 상태는 그대로 — 관리자 승인 뒤 게재. 그리기가 실패해도 결제·주문은 그대로 성공으로 돌려준다
    if (row.design_requested) await ensureAutoBanner(Number(ord.id));
    return { ok: true, data: 'done' };
  }

  // 연장: 마지막 날·단위·금액을 늘린다
  const o = await myOrder(Number(row.advertiser_id), Number(row.order_id));
  if (!o) {
    await sb.from('partner_payments').update({ fail_reason: 'order_missing' }).eq('payment_id', paymentId);
    return { ok: false, error: '결제는 됐지만 연장할 광고를 찾지 못했어요. 곧 연락드릴게요' };
  }
  // 결제일 기준으로 90일 규칙을 한 번 더 본다 — 연장 결제를 여러 건 미리 만들어 두고 차례로 확정하면
  //   준비 때는 통과해도 쌓이면서 90일을 넘을 수 있다. 넘으면 이 연장 결제를 취소한다(2026년 11월 24일)
  if (!extendSpanOk(o.end_date, orderStartDay(p.paidAt), units * UNIT_DAYS)) {
    const ok = await cancelPayment(paymentId, '연장 기간 90일 초과');
    await sb.from('partner_payments').update({ status: ok ? 'refunded' : 'paid', refunded_at: ok ? nowIso : null, fail_reason: 'extend_over_90' }).eq('payment_id', paymentId);
    return { ok: false, error: ok ? `${EXTEND_TOO_EARLY}. 카드 결제는 취소했어요` : '연장할 수 없는 기간이에요. 환불은 따로 처리해 드릴게요' };
  }
  const { error } = await sb
    .from('ad_orders')
    .update({
      end_date: addDaysStr(o.end_date, units * UNIT_DAYS),
      units: Math.min(24, o.units + units),
      amount: o.amount + Number(row.amount),
      vat: o.vat + Number(row.vat),
    })
    .eq('id', o.id);
  if (error) {
    await sb.from('partner_payments').update({ fail_reason: 'extend_failed' }).eq('payment_id', paymentId);
    return { ok: false, error: '결제는 됐지만 연장 저장에 실패했어요. 곧 연락드릴게요' };
  }
  return { ok: true, data: 'done' };
}

/**
 * 환불(관리자가 반려·환불할 때). 관리자 화면 두 곳은 server/admin/refundOrder.ts 를 거쳐 이 함수를 부른다.
 *   포트원 결제 전액 취소 → 결제 기록 'refunded' → 새 광고면 주문 환불·중지, 연장이면 늘린 기간을 되돌린다.
 *   취소가 실패하면 아무것도 바꾸지 않고 이유를 돌려준다.
 */
export async function refundPayment(paymentId: string, reason: string): Promise<Res<null>> {
  const sb = adminOrNull();
  if (!sb) return { ok: false, error: '준비 중이에요' };
  const { data: row } = await sb.from('partner_payments').select('*').eq('payment_id', paymentId).maybeSingle();
  if (!row) return { ok: false, error: '결제를 찾지 못했어요' };
  if (row.status !== 'paid') return { ok: false, error: '결제 완료 건만 환불할 수 있어요' };
  const c = await cancelPaymentResult(paymentId, reason.slice(0, 200) || '광고 반려');
  if (!c.ok) return { ok: false, error: `카드 취소에 실패했어요: ${c.error}` };
  const nowIso = new Date().toISOString();
  // 'paid' → 'refunded' 를 먼저 잡는다. 바뀐 줄이 없으면 동시에 누른 다른 요청이 이미 처리한 것(연장 기간을 두 번 빼지 않게)
  const { data: claimed, error: e1 } = await sb
    .from('partner_payments')
    .update({ status: 'refunded', refunded_at: nowIso })
    .eq('payment_id', paymentId)
    .eq('status', 'paid')
    .select('payment_id');
  if (e1) return { ok: false, error: '카드는 취소됐지만 결제 기록을 저장하지 못했어요. 다시 눌러 주세요' };
  if (!claimed?.length) return { ok: false, error: '이미 환불된 결제예요' };
  if (row.order_id) {
    if (row.kind === 'new') {
      const { error: e2 } = await sb.from('ad_orders').update({ pay_status: 'refunded', run_status: 'stopped', note: `카드 환불: ${reason}`.slice(0, 300) }).eq('id', row.order_id);
      if (e2) return { ok: false, error: '카드는 취소됐지만 주문 상태를 저장하지 못했어요. 다시 눌러 주세요' };
    } else {
      const o = await myOrder(Number(row.advertiser_id), Number(row.order_id));
      if (o) {
        await sb.from('ad_orders').update({
          end_date: addDaysStr(o.end_date, -Number(row.units) * UNIT_DAYS),
          units: Math.max(1, o.units - Number(row.units)),
          amount: Math.max(0, o.amount - Number(row.amount)),
          vat: Math.max(0, o.vat - Number(row.vat)),
        }).eq('id', o.id);
      }
    }
  }
  return { ok: true, data: null };
}

/** 결제 번호 → 만들어진 주문 번호(본인 결제만). 완료 안내 주소용, 없으면 null */
export async function paymentOrderId(paymentId: string, advertiserId: number): Promise<number | null> {
  const sb = adminOrNull();
  if (!sb) return null;
  const { data } = await sb.from('partner_payments').select('order_id,advertiser_id,kind').eq('payment_id', paymentId).maybeSingle();
  if (!data || Number(data.advertiser_id) !== advertiserId || data.kind !== 'new' || data.order_id == null) return null;
  return Number(data.order_id);
}

/**
 * 결제창 실패 사유 기록(2026-10-30): 브라우저가 알려 준 PG 메시지를 partner_payments.fail_reason 에 남긴다.
 *   내 결제이고 아직 'ready' 일 때만, 그리고 포트원에 다시 물어 PAID 가 아닐 때만 'failed' 로 바꾼다(거짓 신고로 결제 건이 망가지지 않게).
 *   포트원이 사유를 갖고 있으면 그것을 우선한다.
 */
export async function recordPayFail(paymentId: string, advertiserId: number, message: string): Promise<boolean> {
  const sb = adminOrNull();
  if (!sb) return false;
  const { data: row } = await sb.from('partner_payments').select('advertiser_id,status').eq('payment_id', paymentId).maybeSingle();
  if (!row || Number(row.advertiser_id) !== advertiserId || row.status !== 'ready') return false;
  const p = await fetchPayment(paymentId);
  if (p && p.status === 'PAID') return false;
  const reason = (p?.failReason || message || '결제 실패').slice(0, 300);
  await sb.from('partner_payments').update({ status: 'failed', fail_reason: reason }).eq('payment_id', paymentId).eq('status', 'ready');
  return true;
}
