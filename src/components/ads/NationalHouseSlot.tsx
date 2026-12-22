'use client';
// ─────────────────────────────────────────────────────────────
// 전국 고정 슬롯(AD-N) — 도토리 인테리어 컨설팅 하우스 배너 — 2026년 11월 04일
//
// [무슨 기능인가]
//   지역 광고 3자리(시도별로 파는 AD-H·AD-P·AD-T·AD-R·AD-F)와 따로 노는 "전국 고정" 자리 1개.
//   어느 지역에서 들어와도 똑같이 "도토리 인테리어 컨설팅"(하자·셀프 인테리어 상담) 배너를 보여 준다.
//   - 광고주 배너와 똑같은 "그림 배너"로 보여 준다(2026-11-04 형아 피드백: 자동 배너 생성기 기준).
//     그림은 견본 생성기(scripts/sponsor-banners/make-style-banners.mjs --house incon)가 만든 2배 밀도 PNG.
//     public/house/incon/<스타일>/<규격>.png — 스타일은 config.ts 의 NATIONAL_HOUSE_STYLE(trust/wood) 한 줄로 바꾼다.
//   - 크기는 기존 맨 위 띠 자리(AD-H)와 같다: 휴대폰 320×100 그림 / PC(lg 이상) 728×90 그림.
//     그리는 방식(picture 로 폭에 따라 그림 고르기·둥근 모서리)은 AdSlot 의 광고주 그림 배너와 같다.
//   - 전화번호는 그림·링크 어디에도 없다. 배너 전체가 홈페이지 링크.
//   - 다른 회사(외부 브랜드) 안내라서 기존 유료 배너와 똑같이 오른쪽 위에 "광고" 표기를 붙인다.
//   - 지역 광고 조회(/api/ads/serve)를 부르지 않는다 → 지역 광고의 노출·순서·집계에 영향 0.
//   - 광고 전역 스위치(ADS_ENABLED)와 따로 논다. 끄려면 config.ts 의 NATIONAL_HOUSE_ENABLED=false.
//   - 누르면 /api/ad-click?h=incon 을 거쳐 클릭을 센 뒤 dtrs-incon.com(utm 붙은 고정 주소)으로 새 창 이동.
//     GA4 에도 house_ad_click 이벤트를 하나 보낸다(광고 차단기 쓰는 사람은 서버 집계로만 잡힘).
//   - 관리자 자리 표시 모드(?ad_preview=all)에서는 다른 자리처럼 점선 표시판으로 위치를 보여 준다.
//
// 2026-12-22: 노출 자리 확대(형아 지시 "컨설팅 배너·광고 띄워라") — 컨설팅 글 본문 중간·글 끝·홈·블로그 목록.
//   place 는 정해진 목록(lib/ads/houseSlots.ts HOUSE_PLACES)만 받고, 클릭 주소에도 &p=<자리>를 붙여
//   서버 집계(kind=house_incon_<자리>)와 GA(house_ad_click.place)에서 자리별로 구분된다.
//
// 2026-12-22(2차): 문구 7종(형아 확정)을 페이지를 열 때마다 무작위로 바꿔 보여 주고, 문구별로 클릭을 나눠 센다.
//   - 글 페이지는 정적으로 만들어져 서버에서 고르면 모두 같은 문구가 되므로 "브라우저에서" 고른다(useEffect).
//     서버 그림·첫 화면에는 그림 없이 같은 비율의 빈 상자만 그려 하이드레이션 불일치가 없고, 높이도 미리 잡혀 밀림이 없다.
//   - 한 화면에 배너가 2개(컨설팅 글 중간·끝)면 이미 떠 있는 문구는 빼고 골라 서로 다르게 나온다.
//   - 그림은 public/house/incon/trust/<번호>/{320x100,728x90}.png, 대체 글자(alt)도 고른 문구로.
//   - 클릭 주소에 &v=<번호> → 서버 집계 kind=house_incon_<자리>-<번호>, GA house_ad_click.variant.
//   - 문구 목록은 lib/ads/houseSlots.ts 의 HOUSE_VARIANTS 한 곳. 거기서 지우면 안 나온다.
//   - 예전 작은 줄 "시공 없이 컨설팅만"은 그림·대체 글자 모두에서 뺐다.
//
// [문구 원칙] 컨설팅 업체라 "시공"을 약속하는 말은 절대 쓰지 않는다(상담만).
// ─────────────────────────────────────────────────────────────
import { useEffect, useState } from 'react';
import { NATIONAL_HOUSE_ENABLED, NATIONAL_HOUSE_STYLE } from '@/lib/ads/config';
import { useAdMapMode } from '@/lib/ads/useServedAd';
import { track } from '@/lib/analytics';
import SponsoredLabel from './SponsoredLabel';
import { HOUSE_IMG_REV, houseVariantAlt, pickHouseVariant, type HousePlace, type HouseVariant } from '@/lib/ads/houseSlots';

/** 그림 주소(문구별) — 휴대폰 320×100, PC 728×90 */
// 2026-12-22: 꼬리 ?r=<판 번호> — 같은 파일 이름으로 그림을 새로 만들어도 옛 그림 캐시가 안 보이게
const imgOf = (v: HouseVariant, size: '320x100' | '728x90') => `/house/incon/${NATIONAL_HOUSE_STYLE}/${v.id}/${size}.png?r=${HOUSE_IMG_REV}`;

/** 지금 화면에 떠 있는 배너들의 문구 번호(같은 화면 배너끼리 겹치지 않게). 배너가 사라지면 뺀다 */
const shown = new Set<string>();

interface NationalHouseSlotProps {
  /** 어디에 붙은 자리인지(GA 이벤트·서버 집계 구분용, 예: 'blog-mid', 'home', 'calc-wallpaper') */
  place: HousePlace;
  /** 부모에서 여백 등을 조정할 때 */
  className?: string;
  /**
   * PC(lg 이상)에서 728×90 넓은 그림을 쓸지 — 본문 폭이 넓은 블로그 글만 true.
   * 계산기는 PC 에서도 오른쪽 칸 폭(약 400px)이 좁아 넓은 그림이 작아지므로 320×100 그대로 가운데.
   */
  wide?: boolean;
}

export default function NationalHouseSlot({ place, className = '', wide = false }: NationalHouseSlotProps) {
  // [2026-12-22 형아 지적: 배너 폭이 다른 본문 상자와 안 맞음] 고정 폭(320·728) 상한을 없애고 놓인 칸 폭에 꽉 채운다.
  //   그림 비율만 지킨다(휴대폰 그림 320:100, wide 자리 PC 그림 728:90). 그림은 2배 밀도(640·1456px)라 넓혀도 선명하다.
  //   높이는 비율로 미리 잡혀 화면 밀림이 없다.
  const box = wide ? 'aspect-[320/100] lg:aspect-[728/90]' : 'aspect-[320/100]';
  const mapMode = useAdMapMode();
  // 문구는 브라우저에서만 고른다(첫 화면은 null → 빈 상자). 정적 페이지라도 볼 때마다 바뀐다.
  const [variant, setVariant] = useState<HouseVariant | null>(null);
  // PC 넓은 그림(728×90)이 보이는지 — 대체 글자를 그 그림 글자(작은 줄)에 맞춘다. 휴대폰 그림은 딱지 글자
  const [pcImg, setPcImg] = useState(false);
  useEffect(() => {
    const v = pickHouseVariant(shown);
    shown.add(v.id);
    setVariant(v);
    setPcImg(wide && window.matchMedia('(min-width: 1024px)').matches);
    return () => {
      shown.delete(v.id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 이 자리 스위치가 꺼져 있으면 자리 자체가 없다(공간 0)
  if (!NATIONAL_HOUSE_ENABLED) return null;

  // 관리자 자리 표시 모드 — 점선 표시판(지역 광고 자리와 구분되게 "전국 고정 슬롯"이라고 적는다)
  if (mapMode) {
    return (
      <div
        className={`relative w-full ${box} mx-auto my-3 flex items-center justify-center text-center ${className}`}
        style={{ border: '2px dashed #0f766e', background: 'rgba(15,118,110,0.08)', borderRadius: 6, padding: 4 }}
        data-ad-slot="AD-N"
        data-ad-kind="map"
      >
        <span style={{ fontSize: 12, fontWeight: 600, color: '#0f766e', lineHeight: 1.3 }}>
          전국 고정 슬롯(AD-N) · 도토리 인테리어 컨설팅 · PC 728×90 · 휴대폰 320×100 · 지역 광고와 별개
        </span>
      </div>
    );
  }

  return (
    <div
      // 상자 크기는 AD-H 와 같은 숫자(휴대폰 320×100, PC 728×90). 최소 높이는 화면 밀림 방지용
      className={`relative w-full ${box} mx-auto my-3 flex items-stretch justify-center ${className}`}
      data-ad-slot="AD-N"
      data-ad-kind="national-house"
    >
      <SponsoredLabel />
      <a
        // 서버 경유 주소: 클릭 수를 센 뒤 고정 주소(dtrs-incon.com + utm)로 보낸다.
        // noreferrer 를 빼야 서버가 "어느 화면에서 눌렀는지"(Referer 경로)를 셀 수 있다.
        // 바깥 사이트로 넘어갈 때는 서버가 Referrer-Policy: no-referrer 로 주소를 지운다.
        href={`/api/ad-click?h=incon&p=${place}${variant ? `&v=${variant.id}` : ''}`}
        target="_blank"
        rel="sponsored noopener"
        onClick={() =>
          track('house_ad_click', {
            slot: 'AD-N',
            brand: 'incon',
            style: NATIONAL_HOUSE_STYLE,
            place,
            variant: variant?.id ?? 'none',
          })
        }
        className="block w-full h-full"
        aria-label="도토리 인테리어 컨설팅 상담 신청(새 창)"
      >
        {/* 화면 폭에 따라 그림을 고른다: wide 자리의 PC(1024px 이상)는 728×90, 그 밖은 320×100 — AdSlot 광고주 배너와 같은 방식.
            그림 비율을 그대로 지켜(h-auto) 글자가 잘리지 않게 한다 */}
        {variant ? (
          <picture className="block w-full h-full">
            {wide && <source media="(min-width: 1024px)" srcSet={imgOf(variant, '728x90')} />}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imgOf(variant, '320x100')}
              alt={houseVariantAlt(variant, pcImg ? 'pc' : 'mobile')}
              width={320}
              height={100}
              className="block w-full h-auto rounded-md"
            />
          </picture>
        ) : (
          // 문구를 고르기 전(서버 그림·첫 화면): 배너 바탕색 빈 상자 — 같은 비율이라 그림이 들어와도 밀리지 않는다
          <span className="block w-full h-full rounded-md" style={{ background: 'linear-gradient(135deg,#0a2456,#123a80)' }} />
        )}
      </a>
    </div>
  );
}
