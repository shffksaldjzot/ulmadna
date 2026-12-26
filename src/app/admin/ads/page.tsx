// ──────────────────────────────────────────────
// 관리자 · 광고 자리 (실제 운영) — 2026년 10월 29일
//
// [무슨 기능인가]
//   1) 시도 17곳 x 자리 종류 판: 오늘 기준 "남은 자리 n/3"
//   2) 광고주 등록 · 주문 만들기(기간·금액·부가세 자동 계산)
//   3) 주문 목록: 입금 확인 · 배너 올리기 · 승인·게재 · 중지/종료 · 만료 7일 전 표시 · 노출·클릭 숫자
//      제작 대행 주문(2026-10-29)은 "제작 대행" 표시 + 입력 내용 보기. 배너를 올리면 '배너 제작 중' → '심사중'
//      2026년 11월 24일: 결제 즉시 자동으로 그린 배너는 "자동" 표시. 자동 그리기가 실패한 주문엔 [자동 제작 다시] 단추
//   결제는 1차로 계좌이체 수동 입금 확인. 카드(PG)가 붙으면 같은 주문 표의 결제 방식·상태 칸을 쓴다.
//   표가 아직 없으면(SQL 미실행) 안내 한 줄만 보인다. 서버 컴포넌트라 열쇠는 브라우저로 안 나간다.
// ──────────────────────────────────────────────
import { SIDO_CODES, REGION_NAMES } from '@/server/admin/format';
import { SLOT_INFO, SIDO_ALL, expiringSoon, kstToday, daysLeft, type SlotKind } from '@/lib/ads/pricing';
import { getBoard, listAdvertisers, listOrders, remaining } from '@/server/ads/store';
import { Card, PageHead, fmt } from '../_ui';
import { styleLabel } from '@/lib/ads/bannerStyles';
import { AdvertiserForm, AutoBannerRetry, OrderActions, OrderForm } from './AdsForms';
import { isAutoBannerPath } from '@/lib/ads/autoBannerRules';
// 도배 결과 화면 예시 링크 만들기용(34평 실크 기본 조건)
import { DEFAULT_CALC_FORM, encodeWallpaperForm } from '@/lib/v1/wallpaperQuery';
// 토탈 판정 글 예시 링크(AD-T 자리 확인용)
import { getAllPostMeta } from '@/lib/blog';

export const dynamic = 'force-dynamic';

/** 판에 보일 자리 5종(견적서 추천은 개수 제한이 없어 판에서 뺌). AD-T 토탈 인테리어 스폰서는 2026-10-29 추가 */
const BOARD_KINDS: SlotKind[] = ['AD-H', 'AD-R', 'AD-P', 'AD-T', 'AD-F'];

const PAY_LABEL: Record<string, string> = { pending: '입금 대기', paid: '입금 확인', refunded: '환불' };
const RUN_LABEL: Record<string, string> = { review: '심사중', live: '게재', ended: '종료', stopped: '중지' };
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;

/** 주문이 만들어진 지 3분이 지났는가(자동 제작 실패 판정용 — 결제 처리 안에서 바로 그리므로 정상이면 몇 초 안에 배너가 붙음) */
function olderThan3Min(createdAt: string): boolean {
  return Date.now() - new Date(createdAt).getTime() > 3 * 60_000;
}

export default async function AdsPage() {
  const today = kstToday();
  const [board, advs, ord] = await Promise.all([getBoard(today), listAdvertisers(), listOrders()]);
  // 지역 선택지 — 맨 끝 '전국'은 준비만(판매 안 함, 2026-10-29). SQL 초안 실행 전엔 저장이 거절된다
  const sidos = [...SIDO_CODES.map((c) => ({ code: c, name: REGION_NAMES[c] })), { code: SIDO_ALL, name: '전국(준비 중·판매 안 함)' }];
  /** 지역 이름(전국 포함) */
  const regionName = (c: string) => (c === SIDO_ALL ? '전국' : REGION_NAMES[c] ?? c);
  // 토탈(인테리어 총론) 판정 글 하나 — 본문 중간 AD-T 자리 확인용
  const totalPost = getAllPostMeta().find((p) => p.process.total);

  if (!advs || !ord) {
    return (
      <div>
        <PageHead title="광고 자리" />
        <Card><p className="text-sm text-gray-500">광고 표를 읽지 못했어요. 20261029_ads_ops.sql 을 실행했는지 확인해 주세요.</p></Card>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHead title="광고 자리" note="오늘 기준 남은 자리 · 계좌이체 입금 확인 방식(카드 결제는 준비 중)" />

      {/* 광고 자리 보기 — 각 화면을 ?ad_preview=all 로 새 창에 열면 모든 자리가 점선 표시판으로 보인다(관리자 로그인 상태에서만) */}
      <Card title="광고 자리 보기">
        <div className="flex flex-wrap gap-2">
          {[
            ['첫 화면(공정 목록)', '/'],
            ['계산기 허브', '/calc'],
            ['도배 계산기', '/calc/wallpaper'],
            ['바닥재 계산기', '/calc/flooring'],
            ['타일 계산기', '/calc/tile'],
            ['미장 계산기', '/calc/mortar'],
            ['타일 물량', '/calc/tile-pro'],
            // 결과 화면은 공유 링크(?d=)가 있어야 결과가 보인다 — 34평 실크 기본 조건 예시를 붙인다
            ['도배 결과 화면', `/calc/wallpaper/result?d=${encodeWallpaperForm({ ...DEFAULT_CALC_FORM, paperType: '실크' })}`],
            ...(totalPost ? [['총론 블로그 글(AD-T)', `/blog/${totalPost.slug}`]] : []),
          ].map(([label, href]) => (
            <a
              key={label}
              href={`${href}${href.includes('?') ? '&' : '?'}ad_preview=all`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-md border border-orange-300 bg-orange-50 px-3 py-1.5 text-sm font-medium text-orange-700"
            >
              {label}
            </a>
          ))}
        </div>
      </Card>

      <Card title="지역별 남은 자리">
        <div className="overflow-x-auto -mx-1">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="py-2 px-2 whitespace-nowrap min-w-[72px] text-left text-[11px] font-medium text-gray-400">지역</th>
                {BOARD_KINDS.map((k) => (
                  <th key={k} className="py-2 px-2 text-center text-[11px] font-medium text-gray-400 whitespace-nowrap">
                    {k}<br /><span className="text-gray-300">{SLOT_INFO[k].name} {SLOT_INFO[k].width}×{SLOT_INFO[k].height}</span>
                    {k === 'AD-T' && <><br /><span className="text-gray-300">30일 {SLOT_INFO[k].price / 10000}만원</span></>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SIDO_CODES.map((c) => (
                <tr key={c} className="border-b border-gray-50">
                  <td className="py-1.5 px-2 text-gray-600 whitespace-nowrap">{REGION_NAMES[c]}</td>
                  {BOARD_KINDS.map((k) => {
                    // '전국' 주문은 모든 지역의 자리를 함께 차지한다
                    const used = (board[c]?.[k] ?? 0) + (board[SIDO_ALL]?.[k] ?? 0);
                    const left = remaining(used, k) ?? 0;
                    // AD-P 는 공정마다 3곳이라 "공정 n건"으로만 보여 준다(공정별 남은 자리는 주문 만들 때 검사)
                    const text = k === 'AD-P' ? (used ? `${used}건` : '비어 있음') : `${left}/3 남음`;
                    return (
                      <td key={k} className="py-1.5 px-2 text-center">
                        <span className={`inline-block w-full rounded-md border py-1 text-[11px] ${
                          k !== 'AD-P' && left === 0 ? 'border-red-200 text-red-700 bg-red-50'
                            : used ? 'border-gray-200 text-brown' : 'border-dashed border-gray-200 text-gray-300'
                        }`}>{text}</span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="광고주 등록"><AdvertiserForm /></Card>
      <Card title="주문 만들기"><OrderForm advertisers={advs.map((a) => ({ id: a.id, name: a.name }))} sidos={sidos} /></Card>

      <Card title={`주문 ${ord.orders.length}건`}>
        {ord.orders.length === 0 ? (
          <p className="text-sm text-gray-400">아직 주문이 없어요</p>
        ) : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-[11px] text-gray-400 text-left">
                  <th className="py-2 px-2 whitespace-nowrap min-w-[200px]">업체 · 자리</th>
                  <th className="py-2 px-2 whitespace-nowrap">기간</th>
                  <th className="py-2 px-2 whitespace-nowrap text-right">금액</th>
                  <th className="py-2 px-2 whitespace-nowrap">상태</th>
                  <th className="py-2 px-2 whitespace-nowrap text-right">노출 · 클릭</th>
                  <th className="py-2 px-2 whitespace-nowrap">작업</th>
                </tr>
              </thead>
              <tbody>
                {ord.orders.map((o) => {
                  const soon = o.run_status === 'live' && expiringSoon(o.end_date, today);
                  const ctr = o.impressions ? ((o.clicks / o.impressions) * 100).toFixed(1) : '-';
                  const img = ord.bannerBase(o.banner_path);
                  // PC 그림(선택) — SQL 초안 실행 전엔 칸이 없어 null
                  const pcImg = ord.bannerBase(o.banner_desktop_path ?? null);
                  // 제작 대행 주문: 배너가 아직 없으면 '배너 제작 중'
                  const designing = !!o.design_requested && !o.banner_path && o.run_status === 'review';
                  // 자동 제작 실패: 결제된 제작 대행 주문인데 3분이 지나도 배너가 없다(결제 처리 안에서 바로 그리므로 정상이면 몇 초 안에 붙음)
                  const autoFailed = designing && o.pay_status === 'paid' && olderThan3Min(o.created_at);
                  const brief = o.design_requested ? o.design_brief ?? null : null;
                  const logo = brief?.logo_path ? ord.bannerBase(brief.logo_path) : null;
                  return (
                    <tr key={o.id} className="border-b border-gray-50 align-top">
                      <td className="py-2 px-2">
                        <p className="font-medium text-gray-700">{o.advertiser_name} <span className="text-[11px] text-gray-300">#{o.id}</span></p>
                        <p className="text-[11px] text-gray-500">{o.slot_kind} · {regionName(o.sido)}{o.process && o.slot_kind !== 'AD-T' ? ` · ${o.process}` : ''}</p>
                        {img && <a href={img} target="_blank" rel="noreferrer" className="text-[11px] text-brown underline">배너 보기</a>}
                        {img && isAutoBannerPath(o.banner_path) && <span className="ml-1 rounded bg-gray-100 px-1 text-[10px] text-gray-500">자동</span>}
                        {designing && o.pay_status === 'paid' && (
                          <div className="mt-0.5 flex flex-wrap items-center gap-1">
                            {autoFailed && <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">자동 제작 실패</span>}
                            <AutoBannerRetry id={o.id} />
                          </div>
                        )}
                        {pcImg && <a href={pcImg} target="_blank" rel="noreferrer" className="ml-2 text-[11px] text-brown underline">PC 배너 보기</a>}
                        {o.design_requested && (
                          <details className="mt-1 text-[11px]">
                            <summary className="cursor-pointer">
                              <span className="rounded bg-orange-50 px-1.5 py-0.5 font-medium text-orange-700">제작 대행</span>
                              <span className="ml-1 text-gray-400">제작비 {won(o.design_fee ?? 0)}</span>
                            </summary>
                            <dl className="mt-1 space-y-0.5 text-gray-600">
                              <div><dt className="inline text-gray-400">상호 </dt><dd className="inline">{brief?.name || o.advertiser_name}</dd></div>
                              <div><dt className="inline text-gray-400">전화 </dt><dd className="inline">{brief?.phone || o.phone || '-'}</dd></div>
                              <div><dt className="inline text-gray-400">소개 </dt><dd className="inline">{brief?.intro || '-'}</dd></div>
                              <div><dt className="inline text-gray-400">강조 </dt><dd className="inline">{brief?.headline || '-'}</dd></div>
                              {/* 원하는 느낌(선택, 2026-10-30 광고주 포털 브리프 칸) */}
                              <div><dt className="inline text-gray-400">스타일 </dt><dd className="inline">{styleLabel(brief?.style)}</dd></div>
                              {brief?.mood && <div><dt className="inline text-gray-400">느낌 </dt><dd className="inline">{brief.mood}</dd></div>}
                              <div><dt className="inline text-gray-400">로고 </dt><dd className="inline">{logo ? <a href={logo} target="_blank" rel="noreferrer" className="text-brown underline">보기</a> : '없음'}</dd></div>
                            </dl>
                          </details>
                        )}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap text-[12px] text-gray-600">
                        {o.start_date}<br />~ {o.end_date}
                        {soon && <span className="block text-[11px] text-red-600">만료 {daysLeft(o.end_date, today)}일 전</span>}
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap text-[12px] text-gray-600">
                        {won(o.amount + o.vat)}<br /><span className="text-gray-400">부가세 {won(o.vat)}</span>
                        <br /><span className="text-gray-400">{o.pay_method === 'card' ? '카드' : '계좌'}</span>
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap text-[12px]">
                        <span className={o.pay_status === 'paid' ? 'text-brown' : o.pay_status === 'refunded' ? 'text-red-700' : 'text-gray-500'}>{PAY_LABEL[o.pay_status]}</span>
                        <br />
                        <span className={o.run_status === 'live' ? 'text-brown font-medium' : autoFailed ? 'text-red-700 font-semibold' : designing ? 'text-orange-700' : 'text-gray-500'}>{autoFailed ? '자동 제작 실패' : designing ? '배너 제작 중' : RUN_LABEL[o.run_status]}</span>
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap text-[12px] tabular-nums text-gray-600">
                        {fmt(o.impressions)} · {fmt(o.clicks)}<br /><span className="text-gray-400">클릭률 {ctr}{ctr === '-' ? '' : '%'}</span>
                      </td>
                      <td className="py-2 px-2 min-w-[220px]">
                        <OrderActions id={o.id} kind={o.slot_kind} payStatus={o.pay_status} cardPaid={o.card_paid} runStatus={o.run_status}
                          hasBanner={!!o.banner_path} hasDesktopBanner={!!o.banner_desktop_path} clickUrl={o.click_url} phone={o.phone} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
