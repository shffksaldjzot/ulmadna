// ──────────────────────────────────────────────
// 물어보기 답변 알림 — 휴대폰 번호 다듬기·가리기 (화면·서버 공용 순수 함수)
//
//   - normalizeKrMobile: "010-1234-5678", "+82 10-1234-5678", "01012345678" → "01012345678"
//     010·011·016·017·018·019 로 시작하는 10~11자리만 받는다(그 밖은 null).
//   - maskPhone: "01012345678" → "010-****-5678" (화면·관리자 목록·로그는 이 모양만)
//   - phoneLast4: 뒤 4자리
//   - maskPhoneInText: 글 속에 섞인 번호를 *** 로(솔라피 오류 응답에 번호가 되돌아올 수 있어서)
// 작성일: 2026년 12월 22일
// ──────────────────────────────────────────────

/** 한국 휴대폰 번호를 숫자 11자리(또는 10자리)로. 휴대폰 번호가 아니면 null */
export function normalizeKrMobile(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  let d = input.replace(/[^0-9+]/g, '');
  // 카카오 사용자 정보는 "+82 10-1234-5678" 꼴로 온다 → 0 붙여 국내 표기로
  if (d.startsWith('+82')) d = `0${d.slice(3)}`;
  else if (d.startsWith('82') && d.length >= 11 && d.length <= 12) d = `0${d.slice(2)}`;
  d = d.replace(/\+/g, '');
  if (d.startsWith('00')) d = d.slice(1); // "+82 010-…"처럼 0이 두 번 붙은 경우
  if (!/^01[016789]\d{7,8}$/.test(d)) return null;
  // 010은 반드시 11자리(010-XXXX-XXXX)
  if (d.startsWith('010') && d.length !== 11) return null;
  return d;
}

/** 뒤 4자리 */
export function phoneLast4(phone: string): string {
  const d = phone.replace(/\D/g, '');
  return d.slice(-4);
}

/** 화면·로그용 가린 번호 "010-****-5678" */
export function maskPhone(phone: string): string {
  const d = phone.replace(/\D/g, '');
  if (d.length < 8) return '***';
  return `${d.slice(0, 3)}-****-${d.slice(-4)}`;
}

/** 글 속 휴대폰 번호를 *** 로 바꾼다(하이픈·공백·+82 표기 포함) */
export function maskPhoneInText(text: string): string {
  return text
    .replace(/(\+?82[-\s]?)?0?1[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/g, '***')
    .replace(/01[016789]\d{7,8}/g, '***');
}

/** 입력 칸에 보여 줄 모양 "010-1234-5678"(입력 중에도 자연스럽게) */
export function formatPhoneInput(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
}
