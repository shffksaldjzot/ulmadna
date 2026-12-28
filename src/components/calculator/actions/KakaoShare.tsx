'use client';

import type { EstimateInput as CalculatorInput, EstimateOutput as CalculatorOutput } from '@/lib/calc-v2/types';
import { formatWon } from '@/lib/format';
import { encodeToUrl } from '@/lib/url-params';
import { withShareUtm } from '@/lib/share-utm';
import { trackShare } from '@/lib/share-track';

interface KakaoShareProps {
  input: CalculatorInput;
  output: CalculatorOutput;
}

export default function KakaoShare({ input, output }: KakaoShareProps) {
  const handleShare = () => {
    const url = encodeToUrl(input);
    const title = `${input.basic.area}평 리모델링 예상 견적: ${formatWon(output.totalWithVat)} (부가세 포함)`;
    const description = '얼마드나에서 확인 — 회원가입 없이 무료';

    // 카카오 SDK가 로드되어 있으면 카카오 공유, 아니면 클립보드 복사
    // 2026-12-25: 보내는 주소에 출처 표시(utm, lib/share-utm.ts) — 홈 계산기라 campaign=home
    const byKakao = typeof window !== 'undefined' && !!(window as any).Kakao?.Share;
    const sent = trackShare({ process: 'home', place: 'home', method: byKakao ? 'kakao' : 'copy' });
    if (byKakao) {
      const link = withShareUtm(url, 'kakao', 'home');
      (window as any).Kakao.Share.sendDefault({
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
    } else {
      // 폴백: 클립보드 복사
      navigator.clipboard.writeText(withShareUtm(url, 'copy', 'home')).then(() => {
        sent.done();
        alert('링크가 복사되었어요. 카카오톡에 붙여넣기 해주세요!');
      });
    }
  };

  return (
    <button
      onClick={handleShare}
      className="flex-1 min-w-[140px] px-4 py-3 bg-[#FEE500] text-[#3C1E1E] rounded-lg text-sm font-medium hover:bg-[#FEE500]/90 transition-colors"
    >
      카카오톡으로 공유
    </button>
  );
}
