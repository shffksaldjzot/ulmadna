// ─────────────────────────────────────────────────────────────
// 전국 고정 슬롯(AD-N, 도토리 인테리어 컨설팅 배너) 자리 도우미 — 2026-12-22
//
// [왜 만들었나]
//   형아 지시(2026-12-22): "도토리 인테리어 컨설팅 배너·광고를 띄워라".
//   예전엔 블로그 글 맨 아래(지역 광고 자리 아래)와 계산기 결과 아래에만 있어서 보는 사람이 거의 없었다.
//   → 컨설팅 성격 글은 본문 첫 소제목 단락 뒤에도 1개, 그 밖의 글은 본문 끝 바로 뒤로 올리고,
//     홈·블로그 목록에도 1개씩 넣는다(한 페이지 최대 2개).
//   자리마다 place 값을 달리 줘서 GA 이벤트와 서버 클릭 집계(contact_clicks_daily 의 kind)에서 구분한다.
// ─────────────────────────────────────────────────────────────

/** 배너가 붙는 자리 이름 — GA place 값이자 서버 집계 kind 꼬리(house_incon_<자리>) */
export const HOUSE_PLACES = [
  'blog-mid', // 컨설팅 성격 글: 본문 첫 소제목 단락 뒤
  'blog-end', // 모든 글: 본문 끝 바로 뒤
  'home', // 홈: 견적 계산기 아래
  'blog-list', // 블로그 목록: 6번째 카드 뒤
  'calc-wallpaper',
  'calc-flooring',
  'calc-mortar',
  'calc-tile',
  'calc-tile-pro',
] as const;

export type HousePlace = (typeof HOUSE_PLACES)[number];

/** 쿼리로 들어온 자리 이름이 목록에 있을 때만 그 값, 아니면 null */
export function parseHousePlace(raw: string | null | undefined): HousePlace | null {
  return raw && (HOUSE_PLACES as readonly string[]).includes(raw) ? (raw as HousePlace) : null;
}

/** 서버 클릭 집계 종류 — 자리를 알면 house_incon_<자리>, 모르면 house_incon(예전 값 그대로) */
export function houseClickKind(place: HousePlace | null): 'house_incon' | `house_incon_${HousePlace}` {
  return place ? `house_incon_${place}` : 'house_incon';
}

/** 컨설팅 성격 글로 보는 태그 낱말(태그 안에 들어 있으면 해당) */
const CONSULTING_TAG_WORDS = ['하자', '견적', '계약', '컨설팅', '감리', '분쟁'];

/** 컨설팅 성격 글인가 — 프런트매터 cta 가 consulting 이거나, 태그에 하자·견적·계약·컨설팅·감리·분쟁 낱말이 있으면 true */
export function isConsultingPost(post: { cta: string | null; tags: string[] }): boolean {
  if (post.cta === 'consulting') return true;
  return post.tags.some((t) => CONSULTING_TAG_WORDS.some((w) => t.includes(w)));
}

/** 열린 수 = 닫힌 수 인지(상자 밖인지) */
function balanced(s: string, open: string, close: string): boolean {
  return s.split(open).length === s.split(close).length;
}

/**
 * 첫 소제목 "뒤 덩어리"(splitAfterFirstH2 의 [1])를 그 소제목 단락의 첫 문단(</p>) 뒤에서 둘로 나눈다.
 *  - 스포일러 상자·인용·목록·표 안의 문단은 건너뛴다(상자를 쪼개면 화면이 깨진다).
 *  - 다음 소제목(<h2) 전까지 알맞은 문단이 없으면 다음 소제목 바로 앞에서 나눈다.
 *  - 그것도 없으면 null(배너 안 넣음).
 */
export function splitAfterFirstParagraph(html: string): [string, string] | null {
  const nextH2 = html.indexOf('<h2');
  const limit = nextH2 < 0 ? html.length : nextH2;
  let from = 0;
  for (;;) {
    const at = html.indexOf('</p>', from);
    if (at < 0 || at > limit) break;
    const cut = at + '</p>'.length;
    const before = html.slice(0, cut);
    const outside =
      balanced(before, '<div class="blog-spoiler">', '</label></div>') &&
      balanced(before, '<blockquote', '</blockquote>') &&
      balanced(before, '<ul', '</ul>') &&
      balanced(before, '<ol', '</ol>') &&
      balanced(before, '<table', '</table>') &&
      balanced(before, '<aside', '</aside>');
    if (outside) return [before, html.slice(cut)];
    from = cut;
  }
  if (nextH2 > 0) return [html.slice(0, nextH2), html.slice(nextH2)];
  return null;
}
