// ──────────────────────────────────────────────
// 공유로 밖에 나가는 주소에 출처 표시(utm) 붙이기 — 2026-12-25
//
// 왜: 카톡·앱 안 브라우저로 공유된 주소는 받은 사람이 열 때 출처(referrer)가 지워져
//     GA 에 "직접 유입"으로 잡힌다(12-25 유입 조사: 직접 중 약 2,000세션이 블로그 글 주소로 바로 들어옴).
//     공유 단추가 내보내는 주소에만 utm 을 붙여 "공유로 들어온 방문"을 따로 센다.
//
// 이름 체계(이벤트 문서 docs/행동측정_20261223/이벤트목록.md 에도 적음)
//   utm_source   = share (고정)
//   utm_medium   = kakao | copy | webshare | x | facebook  (어떤 단추로 내보냈나)
//   utm_campaign = blog | calc | ask | sise | home         (어떤 종류의 페이지였나)
//   기존 utm 사용처(우리 배너 → 외부 사이트 utm_source=ulmadna)와 겹치지 않는다.
//
// 지킬 것
//   - canonical·OG url·사이트맵·구조화 데이터에는 쓰지 않는다(공유 단추가 내보내는 값에만).
//   - 원래 주소의 다른 쿼리(저장 견적 d=, ref=share, c= 등)와 #조각은 그대로 둔다.
//   - 들어올 때 붙어 있던 utm_* 는 지우고 이번 공유 값으로 바꾼다(남의 utm 이 섞이지 않게).
//   - 사용자 식별값·개인정보는 넣지 않는다(정해진 낱말만 들어간다).
//   - 주소를 못 읽으면 원래 문자열을 그대로 돌려준다(공유 자체가 실패하면 안 된다).
// ──────────────────────────────────────────────

export type ShareMedium = 'kakao' | 'copy' | 'webshare' | 'x' | 'facebook';
export type ShareCampaign = 'blog' | 'calc' | 'ask' | 'sise' | 'home';

export const SHARE_UTM_SOURCE = 'share';

const MEDIUMS: readonly ShareMedium[] = ['kakao', 'copy', 'webshare', 'x', 'facebook'];
const CAMPAIGNS: readonly ShareCampaign[] = ['blog', 'calc', 'ask', 'sise', 'home'];

/** 주소 경로 → 페이지 종류(utm_campaign). 모르는 경로는 home */
export function shareCampaignForPath(pathname: string): ShareCampaign {
  const seg = (pathname || '/').split('/')[1] ?? '';
  return (CAMPAIGNS as readonly string[]).includes(seg) && seg !== 'home' ? (seg as ShareCampaign) : 'home';
}

/**
 * 공유용 주소에 utm 세 개를 붙여 돌려준다.
 * @param url 절대 주소(https://...). 상대 주소면 base 를 기준으로 읽는다.
 * @param base 상대 주소일 때 기준(브라우저에선 보통 window.location.origin)
 */
export function withShareUtm(url: string, medium: ShareMedium, campaign: ShareCampaign, base?: string): string {
  if (!MEDIUMS.includes(medium) || !CAMPAIGNS.includes(campaign)) return url;
  let u: URL;
  try {
    u = base ? new URL(url, base) : new URL(url);
  } catch {
    return url;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return url;
  for (const k of [...u.searchParams.keys()]) {
    if (k.toLowerCase().startsWith('utm_')) u.searchParams.delete(k);
  }
  u.searchParams.set('utm_source', SHARE_UTM_SOURCE);
  u.searchParams.set('utm_medium', medium);
  u.searchParams.set('utm_campaign', campaign);
  return u.toString();
}
