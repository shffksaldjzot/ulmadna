'use client';

import { useRef } from 'react';
import type { EstimateInput as CalculatorInput, EstimateOutput as CalculatorOutput } from '@/lib/calc-v2/types';
import { formatWon } from '@/lib/format';
import { encodeToUrl } from '@/lib/url-params';
import { withShareUtm } from '@/lib/share-utm';
import { trackShare } from '@/lib/share-track';
import { getKakaoShare, loadKakaoShare, usePreloadKakaoShare } from '@/lib/kakao-sdk';

interface KakaoShareProps {
  input: CalculatorInput;
  output: CalculatorOutput;
}

export default function KakaoShare({ input, output }: KakaoShareProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  // SDK 를 기다리는 동안 또 눌러도 한 번만 처리한다
  const busy = useRef(false);
  // 2026-12-27: 단추가 화면에 들어오면 카카오 SDK 를 미리 불러 둔다(lib/kakao-sdk.ts)
  usePreloadKakaoShare(buttonRef);

  const handleShare = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const url = encodeToUrl(input);
      const title = `${input.basic.area}평 리모델링 예상 견적: ${formatWon(output.totalWithVat)} (부가세 포함)`;
      const description = '얼마드나에서 확인 — 회원가입 없이 무료';

      // 준비돼 있으면 기다리지 않고 바로 연다(기다리면 공유 창이 팝업으로 막힐 수 있다)
      const kakaoShare = getKakaoShare() ?? (await loadKakaoShare());
      const sent = trackShare({ process: 'home', place: 'home', method: kakaoShare ? 'kakao' : 'copy' });
      if (kakaoShare) {
        try {
          // 2026-12-25: 보내는 주소에 출처 표시(utm, lib/share-utm.ts) — 홈 계산기라 campaign=home
          const link = withShareUtm(url, 'kakao', 'home');
          kakaoShare.sendDefault({
            objectType: 'feed',
            content: {
              title,
              description,
              imageUrl: `${window.location.origin}/opengraph-image.png`,
              link: { mobileWebUrl: link, webUrl: link },
            },
            buttons: [
              { title: '견적 확인하기', link: { mobileWebUrl: link, webUrl: link } },
            ],
          });
          return;
        } catch {
          // 공유 창을 못 열면 아래 링크 복사로 넘어간다
        }
      }
      // 폴백: 클립보드 복사
      try {
        await navigator.clipboard.writeText(withShareUtm(url, 'copy', 'home'));
      } catch {
        alert('링크 복사에 실패했어요. 다시 눌러 주세요.');
        return;
      }
      sent.done('copy');
      alert('링크가 복사되었어요. 카카오톡에 붙여넣기 해주세요!');
    } finally {
      busy.current = false;
    }
  };

  return (
    <button
      ref={buttonRef}
      onClick={handleShare}
      className="flex-1 min-w-[140px] px-4 py-3 bg-[#FEE500] text-[#3C1E1E] rounded-lg text-sm font-medium hover:bg-[#FEE500]/90 transition-colors"
    >
      카카오톡으로 공유
    </button>
  );
}
