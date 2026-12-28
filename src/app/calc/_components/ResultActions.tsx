// ──────────────────────────────────────────────
// v1 허브 — 계산기 결과 화면의 인터랙션 부분(클라이언트) 공용 컴포넌트.
// 원래 도배 계산기(wallpaper/result/ResultActions.tsx)에만 있던 것을 레미탈·바닥재도
// 그대로 쓸 수 있게 계산기 종류에 안 묶이는 공용 위치(_components)로 옮겼다.
//
// 게시판 체크박스(동작 없음, 표시만) + 저장·공유 플로팅 풍선.
// 저장: 비로그인이면 로그인 화면으로, 로그인 상태면 "저장됨"으로만 전환
//   (2026-09-15 확인: 백엔드 저장이 아직 없는 화면 표시 전용 스텁 — TODO는 그대로 남겨둔다).
// 공유: 카카오톡 공유 창. 카카오 SDK 를 못 불러온 경우에만 링크 복사(2026년 12월 27일).
//
// 작성일: 2026년 09월 09일(도배 전용으로 최초 작성)
// 2026년 09월 15일: 디자인 통일 작업 — 레미탈·바닥재 결과 화면도 같이 쓰도록 공용화.
//   공유 문구(shareText)만 계산기마다 다르게 받고 나머지 동작은 완전히 같다.
// ──────────────────────────────────────────────

'use client';

import { useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Checkbox from '@/components/v1/Checkbox';
import Fab from '@/components/v1/Fab';
import Toast, { showToast } from '@/components/v1/Toast';
import { IconLockClosed } from '@/components/v1/icons';
import { withShareUtm } from '@/lib/share-utm';
import { trackShare } from '@/lib/share-track';
import { getKakaoShare, loadKakaoShare, usePreloadKakaoShare } from '@/lib/kakao-sdk';

export function PostToBoardCheckbox() {
  // "게시판에 올리기"는 지금은 저장 동작이 없다(설계 정본 화면 상 표시만).
  // 그래도 체크박스 자체는 눌러 보는 느낌이 있어야 해서 로컬 상태로만 토글한다.
  const [checked, setChecked] = useState(false);
  return (
    <div className="flex items-center gap-[10px] min-h-11">
      <Checkbox checked={checked} onChange={setChecked} label="게시판에 올리기" />
      <span className="inline-flex items-center gap-[5px] text-[14px] text-v1-text-secondary">
        <IconLockClosed />
        비공개
      </span>
    </div>
  );
}

interface ResultFabProps {
  /** 카카오톡 공유 시 보여줄 한 줄 소개 — 계산기마다 다르게 넣는다 */
  shareText: string;
}

export function ResultFab({ shareText }: ResultFabProps) {
  const { data: session } = useSession();
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const fabRef = useRef<HTMLDivElement>(null);
  // SDK 를 기다리는 동안 또 눌러도 한 번만 처리한다
  const busy = useRef(false);
  // 2026-12-27: 단추가 화면에 들어오면 카카오 SDK 를 미리 불러 둔다(lib/kakao-sdk.ts)
  usePreloadKakaoShare(fabRef);

  function handleSave() {
    if (!session?.user) {
      // 2026-09-11 검사관 지적: /calc/login 화면을 없애고 루트 로그인 화면을 그대로 쓰기로 해서
      // 여기서도 리다이렉트를 한 번 거치지 않게 처음부터 /login 으로 바로 보낸다
      router.push('/login');
      return;
    }
    // TODO: 저장한 계산 목록에 실제로 담는 백엔드 연결(내 정보 > 저장한 계산)
    setSaved((v) => !v);
    showToast(setToast, saved ? '저장을 취소했어요' : '저장했어요');
  }

  async function handleShare() {
    // 2026-10-27: 결과 화면에서 다시 공유해도 "공유 유입" 표식(ref=share, c=공정)이 붙게 한다.
    // 이미 붙어 있으면 그대로, 없으면 주소(/calc/<공정>/result)에서 공정 이름을 뽑아 붙인다.
    const u = new URL(window.location.href);
    if (u.searchParams.get('ref') !== 'share') {
      u.searchParams.set('ref', 'share');
      const proc = u.pathname.split('/')[2];
      if (proc) u.searchParams.set('c', proc);
    }
    const url = u.toString();
    if (busy.current) return;
    busy.current = true;
    try {
      // 준비돼 있으면 기다리지 않고 바로 연다(기다리면 공유 창이 팝업으로 막힐 수 있다)
      const kakaoShare = getKakaoShare() ?? (await loadKakaoShare());
      const sent = trackShare({ process: u.pathname.split('/')[2] ?? '', place: 'calc_result', method: kakaoShare ? 'kakao' : 'copy' });
      // 2026-12-25: 복사본·카톡 보낸 주소에 출처 표시(utm, lib/share-utm.ts) — ref=share·c 는 그대로
      if (kakaoShare) {
        try {
          const link = withShareUtm(url, 'kakao', 'calc');
          kakaoShare.sendDefault({
            objectType: 'feed',
            content: {
              title: shareText,
              description: '얼마드나에서 확인 — 회원가입 없이 무료',
              imageUrl: `${window.location.origin}/opengraph-image.png`,
              link: { mobileWebUrl: link, webUrl: link },
            },
            buttons: [{ title: '견적 확인하기', link: { mobileWebUrl: link, webUrl: link } }],
          });
          return;
        } catch {
          // 공유 창을 못 열면 아래 링크 복사로 넘어간다
        }
      }
      try {
        await navigator.clipboard.writeText(withShareUtm(url, 'copy', 'calc'));
        sent.done('copy');
        showToast(setToast, '링크를 복사했어요');
      } catch {
        showToast(setToast, '복사에 실패했어요');
      }
    } finally {
      busy.current = false;
    }
  }

  return (
    <>
      <div ref={fabRef}>
        <Fab saved={saved} onSave={handleSave} onShare={handleShare} />
      </div>
      <Toast message={toast} />
    </>
  );
}
