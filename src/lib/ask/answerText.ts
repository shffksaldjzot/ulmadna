/**
 * 물어보기 답변 본문을 화면에 내보내기 전에 거르는 곳(2026-12-22, 형아 결정)
 *
 * 1) 업체 이름 거름(scrubVendor): 법인 표시((주)·㈜·주식회사)가 붙은 상호와 판독기의 [업체] 자리표를 지운다.
 *    집 PC 작업자(ask_worker/lib/answer.mjs scrubVendor)가 저장 전에 같은 거름을 걸고, 화면이 한 번 더 건다
 *    (이미 올라간 글·AI 댓글까지). 운영 DB 본문은 고쳐 쓰지 않는다.
 *
 * 2) 숫자는 하나만(answerWithoutPosition): "실제 견적과 비교" 리포트가 붙는 글에서는 리포트의 숫자만 보이게,
 *    답변에서 위치·범위 비교(머리 줄 "N원 · 비슷한 견적 26건 중 상위 33%", 비교 표, 통상 범위·중간값·백분위 문장)를 뺀다.
 *    답변은 설명 문장과 "업체에 물어볼 것", 관련 글 안내만 남는다. 답을 만드는 쪽이 아니라 화면에서 거르는 까닭:
 *    리포트는 그릴 수 있을 때만 붙으므로(평형·줄을 못 읽으면 안 붙음) 답변 원문은 숫자를 그대로 갖고 있어야 하고,
 *    이미 올라간 글도 같은 규칙으로 보여야 하기 때문.
 */

const VENDOR_RE = /(?:\(주\)|㈜|주식회사)\s*[^\s|·,()[\]]*|[^\s|·,()[\]]+(?:\(주\)|㈜)|\[업체\]/g;

export function scrubVendor(text: string): string {
  return String(text ?? '')
    .replace(VENDOR_RE, '')
    .replace(/[ \t]{2,}/g, ' ');
}

/** 위치·범위 비교를 말하는 문장·목록 줄(리포트와 겹치는 숫자). "철거 범위"처럼 공사 범위를 뜻하는 말은 남긴다 */
const POSITION_RE =
  /(?:상위|하위)\s*\d|\d+(?:\.\d+)?\s*%|\d+\s*건\s*(?:중|과|와|을|를|기준|가운데)|견적서?\s*\d+\s*건|중간값|통상\s*범위|범위\s*(?:안|밖|위|아래|보다|에|를|의|끝|와는|\()|\d[\d,.]*\s*만\s*(?:원\s*)?~\s*[\d,.]+\s*만|이\s*범위는|위쪽\s*끝|아래쪽\s*끝|\d+\s*줄\s*(?:가운데|중)/;

/** 목록 요약 한 줄("4,778만원 · 비슷한 견적 26건 중 상위 33% · 통상 범위 …")에서 위치·범위 조각만 뺀다(같은 POSITION_RE) */
export function summaryWithoutPosition(summary: string): string {
  return String(summary ?? '')
    .split(/\s*·\s*/)
    .filter(part => part && !POSITION_RE.test(part))
    .join(' · ');
}

/** 한국어 문장 나누기: 마침표·물음표·느낌표 뒤 빈칸 */
const sentences = (p: string) => p.split(/(?<=[.!?])\s+/).filter(Boolean);

export function answerWithoutPosition(md: string): string {
  const blocks = String(md ?? '')
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/);
  const out: string[] = [];
  for (const raw of blocks) {
    const block = raw.trim();
    if (!block) continue;
    const lines = block.split('\n');
    // 비교 표
    if (lines.every(l => l.trim().startsWith('|'))) continue;
    // 머리 줄: **4,778만원** · 비슷한 견적 26건 중 상위 33% · …
    if (/^\*\*[^*]*\*\*\s*·/.test(block)) continue;
    // 목록(머리말 **업체에 물어볼 것.** + "- " 줄)
    if (lines.some(l => /^\s*[-*]\s+/.test(l))) {
      const kept = lines.filter(l => !/^\s*[-*]\s+/.test(l) || !POSITION_RE.test(l));
      if (kept.some(l => /^\s*[-*]\s+/.test(l))) out.push(kept.join('\n'));
      continue;
    }
    // 문단: 위치·범위 문장만 뺀다. **판단.** 같은 머리 낱말은 남는 문장이 있을 때만
    const head = block.match(/^\*\*[^*]+\*\*\s*/)?.[0] ?? '';
    const rest = sentences(block.slice(head.length).replace(/\n/g, ' ')).filter(s => !POSITION_RE.test(s));
    if (rest.length) out.push(head + rest.join(' '));
  }
  return out.join('\n\n');
}
