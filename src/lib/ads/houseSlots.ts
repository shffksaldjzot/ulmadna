// ─────────────────────────────────────────────────────────────
// 전국 고정 슬롯(AD-N, 도토리 인테리어 컨설팅 배너) 자리 도우미 — 2026-12-22
//
// [왜 만들었나]
//   형아 지시(2026-12-22): "도토리 인테리어 컨설팅 배너·광고를 띄워라".
//   예전엔 블로그 글 맨 아래(지역 광고 자리 아래)와 계산기 결과 아래에만 있어서 보는 사람이 거의 없었다.
//   → 컨설팅 성격 글은 본문 첫 소제목 단락 뒤에도 1개, 그 밖의 글은 본문 끝 바로 뒤로 올리고,
//     홈·블로그 목록에도 1개씩 넣는다(한 페이지 최대 2개).
//   자리마다 place 값을 달리 줘서 GA 이벤트와 서버 클릭 집계(contact_clicks_daily 의 kind)에서 구분한다.
//
// 2026-12-22(2차): 배너 문구 7종(형아 확정)을 브라우저에서 무작위로 보여 주고, 문구별로 클릭을 나눠 센다.
//   문구 목록은 아래 HOUSE_VARIANTS 한 곳에만 있다. 여기서 지우면 화면에 안 나오고 클릭 집계도 그 번호를 안 받는다.
//   더할 때는 목록에 한 줄 넣고 그림을 만든다: node scripts/sponsor-banners/make-style-banners.mjs --house incon
//   (생성기가 이 파일을 직접 읽어 public/house/incon/trust/<번호>/{320x100,728x90}.png 를 만든다)
//   집계 종류: house_incon_<자리>-<번호> (예: house_incon_blog-mid-v3). 운영 DB 함수는 house_incon_ 뒤
//   [a-z0-9-] 1~20자만 받으므로, 가장 긴 자리(calc-wallpaper 14자)+'-v99'(4자)=18자 이내로 번호는 v1~v99 만 쓴다.
//
// 2026-12-22(3차): 물어보기 게시판 자리 2개 추가(형아 지시 — "견적서 봐 주세요" 글이 늘어 견적 검토가 필요한 사람에게 보이려고).
//   ask-post(글 상세 AI 답변 바로 아래), ask-list(목록 5번째 카드 뒤). 가장 긴 house_incon_ask-post-v99 꼬리도 11자.
//   PC 오른쪽 옆 칸(ask-side)은 넣지 않았다 — 목록 안 배너와 한 화면에 두 개가 되어 과하다.
// ─────────────────────────────────────────────────────────────

/** 배너가 붙는 자리 이름 — GA place 값이자 서버 집계 kind 꼬리(house_incon_<자리>) */
export const HOUSE_PLACES = [
  'blog-mid', // 컨설팅 성격 글: 본문 첫 소제목 단락 뒤
  'blog-end', // 모든 글: 본문 끝 바로 뒤
  'home', // 홈: 견적 계산기 아래
  'blog-list', // 블로그 목록: 6번째 카드 뒤
  'ask-post', // 물어보기 글 상세: AI 답변 바로 아래
  'ask-list', // 물어보기 목록: 5번째 카드 뒤
  'calc-wallpaper',
  'calc-flooring',
  'calc-mortar',
  'calc-tile',
  'calc-tile-pro',
  'sise', // 인테리어 시세 페이지: 맨 끝(2026-12-22)
  'report', // 물어보기 글 상세: 내 견적서 비교 리포트 맨 끝(2026-12-22, 이 자리가 있으면 ask-post 배너는 안 띄움)
] as const;

export type HousePlace = (typeof HOUSE_PLACES)[number];

/** 쿼리로 들어온 자리 이름이 목록에 있을 때만 그 값, 아니면 null */
export function parseHousePlace(raw: string | null | undefined): HousePlace | null {
  return raw && (HOUSE_PLACES as readonly string[]).includes(raw) ? (raw as HousePlace) : null;
}

/** 작은 줄(보조 문구) 2가지 — PC 그림(728×90)에만 보인다. 예전 "시공 없이 컨설팅만"은 2026-12-22 없앰 */
export const HOUSE_SUB_A = '전국 상담 · 업체 편이 아닌 내 편 전문가';
export const HOUSE_SUB_B = '전국 상담 · 견적·계약·하자, 내 입장에서 봅니다';

/**
 * 휴대폰 그림(320×100) 왼쪽 위 딱지 — 휴대폰 그림엔 작은 줄이 없고 이 딱지만 있다(2026-12-22 형아 지시).
 * 기본은 "내 편 전문가". 큰 문구에 이미 "내 편"이 들어간 문구(v5·v9)는 말이 겹쳐서 "전국 상담".
 */
export const HOUSE_BDG_MINE = '내 편 전문가';
export const HOUSE_BDG_NATIONAL = '전국 상담';

/** 그림 판 번호 — 그림을 새로 만들면 올린다(주소 꼬리 ?r= 로 브라우저·CDN 옛 그림 캐시를 피함) */
export const HOUSE_IMG_REV = '2';

/**
 * 컨설팅 배너 문구 목록(형아 확정 2026-12-22). hl 안의 *글자* 는 그림에서 강조색으로 칠한다.
 * [문구 원칙] 컨설팅 업체라 "시공"을 약속하는 말은 쓰지 않는다.
 * id 는 v + 숫자(v1~v99) — 그림 폴더 이름이자 집계 종류 꼬리.
 */
export const HOUSE_VARIANTS = [
  { id: 'v1', hl: '하자·셀프 인테리어, *혼자 고민 말고* 물어보세요', sub: HOUSE_SUB_B, bdg: HOUSE_BDG_MINE },
  { id: 'v2', hl: '받은 견적서, *계약 전에* 한 번 같이 봐 드립니다', sub: HOUSE_SUB_A, bdg: HOUSE_BDG_MINE },
  { id: 'v3', hl: '인테리어 사고 한 번이면 *1~2천만 원*, 시작 전에 물어보세요', sub: HOUSE_SUB_A, bdg: HOUSE_BDG_MINE },
  { id: 'v4', hl: '공사는 늦어지고 *잔금만 남았다면*', sub: HOUSE_SUB_B, bdg: HOUSE_BDG_MINE },
  { id: 'v5', hl: '업체와 말이 안 통할 때, *내 편 전문가* 한 명', sub: HOUSE_SUB_B, bdg: HOUSE_BDG_NATIONAL },
  { id: 'v6', hl: '입주했는데 *하자가 한가득*이라면', sub: HOUSE_SUB_A, bdg: HOUSE_BDG_MINE },
  { id: 'v7', hl: '견적보다 *먼저 볼 것*, 같이 짚어 드립니다', sub: HOUSE_SUB_A, bdg: HOUSE_BDG_MINE },
  // 2026-12-22(4차): 반셀프 기둥 글과 함께 반셀프 문구 2종 추가(형아 OK)
  { id: 'v8', hl: '반셀프 공정 순서, *꼬이기 전에* 물어보세요', sub: HOUSE_SUB_A, bdg: HOUSE_BDG_MINE },
  { id: 'v9', hl: '기술자마다 말이 다를 때, *내 편 한 명*', sub: HOUSE_SUB_B, bdg: HOUSE_BDG_NATIONAL },
] as const satisfies readonly { id: string; hl: string; sub: string; bdg: string }[];

export type HouseVariant = (typeof HOUSE_VARIANTS)[number];
export type HouseVariantId = HouseVariant['id'];

/** 쿼리로 들어온 문구 번호가 목록에 있을 때만 그 값, 아니면 null */
export function parseHouseVariant(raw: string | null | undefined): HouseVariantId | null {
  return raw && HOUSE_VARIANTS.some((v) => v.id === raw) ? (raw as HouseVariantId) : null;
}

/** 강조 표시(*)를 뺀 맨 글자 — 그림 대체 글자(alt)용 */
export function plainHouseText(t: string): string {
  return t.replace(/\*/g, '');
}

/** 고른 문구의 그림 대체 글자 — 그림 속 글자와 같게(PC 그림은 작은 줄, 휴대폰 그림은 딱지) */
export function houseVariantAlt(v: HouseVariant, size: 'pc' | 'mobile' = 'pc'): string {
  return `도토리 인테리어 컨설팅 — ${plainHouseText(v.hl)}. ${size === 'pc' ? v.sub : v.bdg}. 상담 신청`;
}

/**
 * 문구 하나 고르기 — 이미 이 화면에 떠 있는 문구(taken)는 빼고 무작위(한 페이지 배너 2개가 서로 다르게).
 * 전부 떠 있으면 전체에서 고른다. rand 는 시험용으로 바꿔 끼울 수 있다.
 */
export function pickHouseVariant(taken: ReadonlySet<string>, rand: () => number = Math.random): HouseVariant {
  const free = HOUSE_VARIANTS.filter((v) => !taken.has(v.id));
  const pool = free.length ? free : HOUSE_VARIANTS;
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}

/**
 * 서버 클릭 집계 종류 — 자리를 알면 house_incon_<자리>, 문구 번호까지 알면 house_incon_<자리>-<번호>,
 * 자리를 모르면 house_incon(예전 값 그대로). 문구 번호만 있고 자리를 모르면 번호는 버린다.
 */
export function houseClickKind(
  place: HousePlace | null,
  variant: HouseVariantId | null = null,
): 'house_incon' | `house_incon_${HousePlace}` | `house_incon_${HousePlace}-${HouseVariantId}` {
  if (!place) return 'house_incon';
  return variant ? `house_incon_${place}-${variant}` : `house_incon_${place}`;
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
