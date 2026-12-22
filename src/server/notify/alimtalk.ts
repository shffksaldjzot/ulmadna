// ─────────────────────────────────────────────────────────────
// 카카오 알림톡 보내기 (발송 대행: 솔라피 REST, 서버 전용) — 2026년 12월 22일
//
// [무슨 기능인가]
//   솔라피 /messages/v4/send 에 알림톡 한 건을 보낸다. SDK 없이 fetch 한 번.
//   알림톡이 실패하면 솔라피가 같은 내용을 문자(SMS/LMS)로 대신 보낸다(from = 등록된 발신번호).
//   모이다공구 쪽 lib/kakaoAlimtalk.ts 와 같은 서명·같은 요청 모양이다(코드는 공유하지 않음).
//
// [안전 모드]
//   아래 값이 하나라도 없으면 보내지 않고 { ok:false, reason } 만 돌려준다(부르는 쪽이 기록만 남김).
//     ASK_NOTIFY_ENABLED=1        전체 스위치(기본 꺼짐)
//     SOLAPI_API_KEY / SOLAPI_API_SECRET
//     SOLAPI_PF_ID                얼마드나 카카오 채널(발신 프로필) 번호
//     SOLAPI_TEMPLATE_ASK_ANSWER  심사 통과한 "답변 등록 안내" 템플릿 번호
//     SOLAPI_SENDER               대체 문자 발신번호(솔라피에 등록된 번호)
//   ALIMTALK_ONLY_PHONES(쉼표로 번호 나열)가 있으면 그 번호에만 보낸다(시험 기간용, 모이다와 같은 방식).
//
// [원칙]
//   - 예외를 던지지 않는다. 실패해도 답변 등록은 그대로 간다.
//   - 로그에 번호 전체를 남기지 않는다(뒤 4자리 또는 ***).
// ─────────────────────────────────────────────────────────────
import 'server-only';
import crypto from 'node:crypto';
import { maskPhone, maskPhoneInText, normalizeKrMobile } from '@/lib/ask/phone';

/** 이 모듈이 읽는 환경변수 이름(운영자가 Vercel 에 넣을 이름 목록과 같다) */
export const ALIMTALK_ENV_KEYS = ['ASK_NOTIFY_ENABLED', 'SOLAPI_API_KEY', 'SOLAPI_API_SECRET', 'SOLAPI_PF_ID', 'SOLAPI_TEMPLATE_ASK_ANSWER', 'SOLAPI_SENDER'] as const;

export type AlimtalkEnv = Partial<Record<(typeof ALIMTALK_ENV_KEYS)[number] | 'ALIMTALK_ONLY_PHONES', string | undefined>>;

/** 보낸 결과 사유(로그·발송 기록 표에 남기는 낱말 — 번호·오류 본문은 담지 않는다) */
export type AlimtalkReason = 'sent' | 'switch_off' | 'not_configured' | 'bad_phone' | 'only_phones' | 'http_error' | 'timeout' | 'network_error';

export interface AlimtalkResult {
  ok: boolean;
  reason: AlimtalkReason;
  status?: number;
  messageId?: string;
}

/** 스위치가 켜져 있나 */
export function notifySwitchOn(env: AlimtalkEnv = process.env as AlimtalkEnv): boolean {
  return (env.ASK_NOTIFY_ENABLED || '').trim() === '1';
}

/** 보낼 준비가 됐나 — 빠진 환경변수 이름 목록(값은 절대 돌려주지 않는다) */
export function alimtalkReadiness(env: AlimtalkEnv = process.env as AlimtalkEnv): { ready: boolean; missing: string[] } {
  const missing = ALIMTALK_ENV_KEYS.filter((k) => (k === 'ASK_NOTIFY_ENABLED' ? !notifySwitchOn(env) : !(env[k] || '').trim()));
  return { ready: missing.length === 0, missing: [...missing] };
}

/** 시험용 허용 번호 목록에 있나(목록이 비어 있으면 모두 허용) */
export function isPhoneAllowed(phone: string, onlyPhones: string | undefined): boolean {
  const list = (onlyPhones || '')
    .split(',')
    .map((s) => normalizeKrMobile(s.trim()))
    .filter((s): s is string => !!s);
  if (list.length === 0) return true;
  return list.includes(phone);
}

/** 솔라피 HMAC-SHA256 인증 머리글(date·salt 를 받아 시험할 수 있게 분리) */
export function solapiAuthHeader(apiKey: string, apiSecret: string, date: string, salt: string): string {
  const signature = crypto.createHmac('sha256', apiSecret).update(date + salt).digest('hex');
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`;
}

/** 솔라피에 보낼 본문(시험에서 모양을 확인할 수 있게 분리) */
export function buildSolapiBody(p: { to: string; from: string; pfId: string; templateId: string; variables: Record<string, string> }) {
  return {
    message: {
      to: p.to,
      from: p.from.replace(/\D/g, ''),
      kakaoOptions: {
        pfId: p.pfId,
        templateId: p.templateId,
        variables: p.variables,
        // disableSms 를 주지 않는다 = 알림톡 실패 시 문자로 대체 발송(솔라피 기본값)
      },
    },
  };
}

const TIMEOUT_MS = 8000;

/**
 * 알림톡 한 건 보내기. 예외를 던지지 않는다.
 * variables 의 이름은 템플릿 표기 그대로("#{질문제목}").
 */
export async function sendAlimtalk(
  input: { to: string; variables: Record<string, string>; templateId?: string },
  opts: { env?: AlimtalkEnv; fetchImpl?: typeof fetch } = {},
): Promise<AlimtalkResult> {
  const env = opts.env ?? (process.env as AlimtalkEnv);
  const doFetch = opts.fetchImpl ?? fetch;

  if (!notifySwitchOn(env)) return { ok: false, reason: 'switch_off' };
  const { ready, missing } = alimtalkReadiness(env);
  if (!ready) {
    console.info(`[alimtalk] 안전 모드 — 보내지 않음(빠진 설정: ${missing.join(', ')})`);
    return { ok: false, reason: 'not_configured' };
  }
  const to = normalizeKrMobile(input.to);
  if (!to) return { ok: false, reason: 'bad_phone' };
  if (!isPhoneAllowed(to, env.ALIMTALK_ONLY_PHONES)) {
    console.info(`[alimtalk] 시험 허용 목록 밖 — 보내지 않음(${maskPhone(to)})`);
    return { ok: false, reason: 'only_phones' };
  }

  const body = buildSolapiBody({
    to,
    from: env.SOLAPI_SENDER as string,
    pfId: (env.SOLAPI_PF_ID as string).trim(),
    templateId: (input.templateId || (env.SOLAPI_TEMPLATE_ASK_ANSWER as string)).trim(),
    variables: input.variables,
  });

  try {
    const res = await doFetch('https://api.solapi.com/messages/v4/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: solapiAuthHeader((env.SOLAPI_API_KEY as string).trim(), (env.SOLAPI_API_SECRET as string).trim(), new Date().toISOString(), crypto.randomBytes(16).toString('hex')),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
    const text = await res.text().catch(() => '');
    if (!res.ok) {
      console.warn('[alimtalk] 발송 실패', res.status, maskPhoneInText(text).slice(0, 300));
      return { ok: false, reason: 'http_error', status: res.status };
    }
    let messageId: string | undefined;
    try {
      const j = JSON.parse(text) as { messageId?: unknown };
      if (typeof j.messageId === 'string') messageId = j.messageId;
    } catch {
      /* 응답 모양이 달라도 접수는 된 것으로 본다 */
    }
    return { ok: true, reason: 'sent', messageId };
  } catch (err) {
    const timeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    console.warn('[alimtalk] 호출 오류', maskPhoneInText(err instanceof Error ? err.message : String(err)));
    return { ok: false, reason: timeout ? 'timeout' : 'network_error' };
  }
}
