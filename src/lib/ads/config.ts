// ─────────────────────────────────────────────────────────────
// 광고 슬롯 in-memory 설정 + 슬롯 결정 함수
//  - DB/Supabase 연동 없음 (Phase 3 보류). 광고주 0명 단계라 불필요.
//  - 향후 광고주 발생 시 resolveAdContent 함수만 교체하거나
//    이 파일을 DB 조회로 대체하면 됨 — 컨테이너 구조(§5.1)는 그대로 유지.
// ─────────────────────────────────────────────────────────────

import type {
  AdContentKind,
  AdSlotId,
  AdSlotKey,
  AdSlotSize,
  AdResolveContext,
  ResolvedAdContent,
} from './types';
import { ADSENSE_SLOTS } from './adsense';

// 슬롯별 규격 — 모바일 기준 (v2 명세 §4 표)
//  - desktop: PC(lg 이상, 1024px~) 전용 규격. 2026-10-29 형아 결정으로 AD-H·AD-F 만 728×90.
//    AdSlot 이 lg 이상에서 이 규격 상자로 바뀐다(배너에 PC 그림이 없으면 휴대폰 그림을 가운데).
export const AD_SLOT_SIZES: Record<AdSlotId, AdSlotSize> = {
  'AD-H': { width: 320, height: 100, desktop: { width: 728, height: 90 } },
  'AD-P': { width: 320, height: 50 },
  // 토탈 인테리어 스폰서(2026-10-29) — 공정 스폰서와 같은 320×50 한 줄 배너
  'AD-T': { width: 320, height: 50 },
  'AD-R': { width: 300, height: 250, responsive: true },
  'AD-F': { width: 320, height: 50, desktop: { width: 728, height: 90 } },
};

// ── 오픈 기념 첫 광고주 무료(2026-10-30 형아 결정) ───────────────
//  - 결제한 적 있는 광고주가 이 수 미만이면, 새 광고주의 "첫 주문" 첫 30일 단위를 0원으로 한다.
//  - 0 으로 두면 프로모션이 꺼진다(화면 안내 줄도 사라짐). 판정은 lib/ads/promo.ts, 서버 확인은 server/partner/pay.ts.
export const FIRST_FREE_ADVERTISERS = 3;

// AD-P 노출 캡 — 한 페이지 로드당 최대 노출 슬롯 수 (v2 명세 §6.3)
// 사용자 결정: 4. 향후 관리자 설정값으로 빼야 함 (현재는 in-memory 상수).
export const AD_P_MAX_PER_PAGE = 4;

// ── 광고 전역 ON/OFF 스위치 (2026년 06월 29일 추가) ───────────────
//  - false면 모든 슬롯이 collapse(=화면에서 완전히 사라짐, 공간 0).
//  - 사용자 요청: 광고주·애드센스 0인 상태라 빈 House Ad가 화면만 차지 → 전부 끔.
//  - 나중에 실제 광고/애드센스 생기면 이 값만 true로 바꾸면 시스템 그대로 부활.
export const ADS_ENABLED = false;

// "광고" 라벨 표기 대상 (v2 명세 §5.5: 매칭 오인 방지)
//  - banner/adsense 노출 시 라벨 표시
//  - house ad는 자사 콘텐츠라 라벨 X
export const SHOW_SPONSORED_LABEL_FOR: ReadonlyArray<AdContentKind> = ['banner', 'adsense'];

// ─────────────────────────────────────────────────────────────
// 슬롯 결정 로직 — 현재(런칭 초기) 상태:
//  - 자체 광고 0개 + 애드센스 미승인 (v2 명세 §5.4)
//  - AD-H, AD-R: house ad로 채움 (독점 슬롯은 절대 비거나 접히지 않음, §5.3)
//  - AD-P, AD-F: collapse (로테이션 슬롯은 광고 없으면 접힘, §5.3)
//  - AD-P 노출 캡 초과 시도 collapse
//
// 향후 단계별 확장 지점:
//  - 자체 광고 발생 시 → AD-H/AD-R/AD-P/AD-F에서 banner 반환 (광고-공정 매칭은 AD-P)
//  - 애드센스 승인 시 → AD-H/AD-R 폴백 체인에 adsense 추가
// ─────────────────────────────────────────────────────────────
export function resolveAdContent(
  key: AdSlotKey,
  context: AdResolveContext = {},
): ResolvedAdContent {
  // 광고 전역 OFF — 모든 슬롯 접힘(공간 0). 광고 부활 시 ADS_ENABLED=true 한 줄만 변경.
  if (!ADS_ENABLED) {
    return { kind: 'collapse' };
  }

  // AD-P 노출 캡 — 애드센스든 아니든 캡 넘으면 접힘 (§6.3)
  if (
    key.id === 'AD-P' &&
    context.adPPageIndex !== undefined &&
    context.adPPageIndex >= AD_P_MAX_PER_PAGE
  ) {
    return { kind: 'collapse' };
  }

  // 애드센스 슬롯ID가 설정된 슬롯은 구글 광고 게재 (승인·슬롯ID 입력 시 활성)
  const adsenseSlot = ADSENSE_SLOTS[key.id];
  if (adsenseSlot) {
    return { kind: 'adsense', adsenseSlot };
  }

  switch (key.id) {
    case 'AD-H':
    case 'AD-R':
      // 독점 슬롯 — 광고 없어도 항상 house ad로 채움 (§5.3)
      return { kind: 'house' };

    case 'AD-F':
    case 'AD-T':
      // 로테이션 슬롯 — 광고주 0명이라 접힘 (§5.3)
      // AD-T(토탈 인테리어 스폰서)도 같은 방식: 산 업체가 없으면 자리 자체가 사라진다
      return { kind: 'collapse' };

    case 'AD-P': {
      // 노출 캡 초과 시 즉시 접힘 (§6.3)
      if (
        context.adPPageIndex !== undefined &&
        context.adPPageIndex >= AD_P_MAX_PER_PAGE
      ) {
        return { kind: 'collapse' };
      }
      // 광고주 0명 — 캡 안에서도 모두 접힘
      // 광고주 발생 시 여기서 공정-광고주 매칭 후 banner 반환 (§6.2)
      // 매칭 규칙: key.processGroup 라벨에 대응하는 단종업체 광고만 노출
      return { kind: 'collapse' };
    }
  }
}

// ─────────────────────────────────────────────────────────────
// 전국 고정 슬롯(AD-N) — 2026년 11월 04일 형아 결정
//  - 지역 광고 3자리(AD-H·AD-P·AD-T·AD-R·AD-F, 시도별 판매)와 완전히 별개인 자리 1개.
//  - 지역·광고주 주문과 상관없이 전국 어디서나 "도토리 인테리어 컨설팅" 하우스 배너를 기본으로 보여 준다.
//  - 위의 광고 전역 스위치(ADS_ENABLED)와도 따로 논다(그 스위치가 꺼져 있어도 이 자리는 보임).
//    이 자리만 끄려면 NATIONAL_HOUSE_ENABLED 를 false 로 바꾼다(자리 자체가 사라짐, 공간 0).
//  - 지역 광고 조회(/api/ads/serve)·노출 순서·하우스 폴백 규칙(AD-H/AD-R=자체 안내, AD-P/AD-F=접힘)에는 손대지 않는다.
//  - 클릭은 /api/ad-click?h=incon 을 거쳐 센 뒤(문의 클릭 표, 종류 house_incon) 아래 주소로 보낸다.
// ─────────────────────────────────────────────────────────────
export const NATIONAL_HOUSE_ENABLED = true;

/**
 * 전국 고정 슬롯 배너 그림 스타일 — 'trust'(신뢰 블루) 또는 'wood'(따뜻한 우드). 이 한 줄만 바꾸면 전환된다.
 *  그림: public/house/incon/<스타일>/<규격>.png (만드는 법: node scripts/sponsor-banners/make-style-banners.mjs --house incon)
 *  2026-12-22: 문구 7종 무작위 노출로 그림이 public/house/incon/trust/<문구번호>/<규격>.png 로 바뀌었고 trust 만 만든다.
 *   (wood 로 바꾸려면 생성기 HOUSE.incon.styles 에 wood 를 넣고 그림부터 만들 것 — 그래서 타입을 trust 하나로 묶음)
 */
export const NATIONAL_HOUSE_STYLE: 'trust' = 'trust';

/** 전국 고정 슬롯 배너가 보내는 주소(고정값 — 쿼리로 받지 않아 열린 이동 불가) */
export const NATIONAL_HOUSE_URL =
  'https://dtrs-incon.com/?utm_source=ulmadna&utm_medium=banner&utm_campaign=house';
