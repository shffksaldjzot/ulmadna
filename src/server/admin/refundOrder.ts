// ─────────────────────────────────────────────────────────────
// 관리자 · 광고 주문 환불 한 곳 (서버 전용) — 2026년 12월 26일
//
// [왜 만들었나]
//   환불 단추가 두 군데(/admin/ads "환불", /admin/advertisers "반려(환불)") 있는데, 앞의 것은 장부만 바꾸고
//   카드 취소를 하지 않았다. 두 단추가 같은 함수를 쓰게 해서 "장부만 환불"이 생기지 않게 한다.
//
// [규칙]
//   - 이 주문에 묶인 결제 완료(paid) 카드 결제가 있으면 전부 포트원 전액 취소 → 모두 성공한 뒤에만 주문을 환불로 바꾼다.
//     30일 연장을 카드로 더 냈으면 연장 결제도 함께 취소한다(연장 먼저, 새 광고 결제 마지막).
//   - 하나라도 취소에 실패하면 주문 상태를 바꾸지 않고 이유를 돌려준다. 이미 취소된 결제는 기록에 남아 다시 눌러도 또 취소하지 않는다.
//   - 카드 결제가 없는 주문(계좌이체·무료)은 상태만 환불·중지로 바꾼다.
//   - 결제 기록을 읽지 못하면 카드 결제가 있는지 알 수 없으므로 아무것도 바꾸지 않는다.
//   - 일부(일할) 환불은 하지 않는다.
// ─────────────────────────────────────────────────────────────
import 'server-only';
import { adminOrNull } from '@/lib/ask/server';
import { refundPayment } from '@/server/partner/pay';
import { setPayStatus } from '@/server/ads/store';

type Res = { ok: true; data: { card: boolean } } | { ok: false; error: string };

/**
 * 주문 한 건 전액 환불.
 * @param reason 관리자가 적은 사유(비어도 됨). 적으면 주문 메모에 남고 광고주 화면에도 보인다
 */
export async function refundOrder(orderId: number, reason: string): Promise<Res> {
  const sb = adminOrNull();
  if (!sb) return { ok: false, error: '저장소에 연결하지 못했어요' };
  const { data: o, error: e1 } = await sb.from('ad_orders').select('id,pay_status,pay_ref').eq('id', orderId).maybeSingle();
  if (e1) return { ok: false, error: '주문을 읽지 못했어요. 잠시 뒤 다시 눌러 주세요' };
  if (!o) return { ok: false, error: '주문을 찾지 못했어요' };
  if (o.pay_status === 'refunded') return { ok: false, error: '이미 환불된 주문이에요' };

  const { data: pays, error: e2 } = await sb.from('partner_payments').select('payment_id,kind').eq('order_id', orderId).eq('status', 'paid');
  if (e2 || !pays) return { ok: false, error: '카드 결제 기록을 읽지 못해 환불하지 않았어요. 잠시 뒤 다시 눌러 주세요' };

  // 주문의 결제 번호(pay_ref)로도 한 번 더 찾는다 — 결제 직후 결제 기록에 주문 번호를 적는 데 실패했으면 위에서 안 잡힌다
  const linkedNew = pays.some((p) => p.kind === 'new');
  if (!linkedNew && o.pay_ref) {
    const { data: more, error: e3 } = await sb.from('partner_payments').select('payment_id,kind').eq('payment_id', o.pay_ref).eq('status', 'paid');
    if (e3 || !more) return { ok: false, error: '카드 결제 기록을 읽지 못해 환불하지 않았어요. 잠시 뒤 다시 눌러 주세요' };
    pays.push(...more);
  }

  // 연장 결제 먼저, 새 광고 결제(주문을 환불로 바꾸는 것)는 맨 마지막
  const list = [...pays].sort((a, b) => Number(a.kind === 'new') - Number(b.kind === 'new'));
  let done = 0;
  for (const p of list) {
    const r = await refundPayment(String(p.payment_id), reason.trim().slice(0, 200) || '관리자 환불');
    if (!r.ok) return { ok: false, error: done ? `${r.error} (카드 결제 ${list.length}건 중 ${done}건은 취소됨)` : r.error };
    done++;
  }
  // 새 광고 카드 결제를 취소했으면 refundPayment 가 주문까지 환불·중지로 바꿨다
  if (linkedNew) return { ok: true, data: { card: true } };

  // 카드 결제가 없거나(계좌이체·무료) 새 광고 결제가 주문에 안 묶여 있던 주문 → 주문 상태를 여기서 바꾼다
  const r = await setPayStatus(orderId, 'refunded', undefined);
  if (!r.ok) return { ok: false, error: r.error ?? '저장하지 못했어요' };
  if (reason.trim()) await sb.from('ad_orders').update({ note: `환불: ${reason.trim()}`.slice(0, 300) }).eq('id', orderId);
  return { ok: true, data: { card: done > 0 } };
}
