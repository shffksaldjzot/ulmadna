// ──────────────────────────────────────────────
// 물어보기 목록 — 질문하기 단추들 + 오늘 남은 질문 한 줄 (브라우저 부품)
//
// 목록 화면 자체는 서버가 그리는 정적 화면이라, 로그인한 사람마다 다른 "남은 수"는
// 이 부품이 화면에서 따로 불러 채운다.
//   variant="title" : PC 제목 오른쪽 단추
//   variant="row"   : 목록 위 PC 단추
//   variant="quota" : 머리 안 "오늘 남은 질문" 한 줄(2026-10-29: 한 줄만 — compact)
//   variant="fab"   : 모바일 떠 있는 "+ 질문하기"
// 작성일: 2026년 10월 03일
// 2026-12-22: 떠 있는 "+ 질문하기"가 컨설팅 배너의 "상담 신청"을 가리던 문제 — 배너가 화면 아래쪽(단추가 떠 있는 높이)에
//   들어와 있는 동안엔 단추를 살짝 내려 감춘다(투명+아래로 12px, 0.2초). 배너가 위로 지나가면 다시 나온다.
//   배너는 목록을 받아 온 뒤에 생기기도 해서 화면에 새로 붙는 배너도 찾아 지켜본다.
// ──────────────────────────────────────────────
'use client';

import { useEffect, useState } from 'react';
import { AskAskButton, AskQuotaLine, useAskQuota } from './AskQuota';
import { IcPlus } from './icons';

export default function AskListActions({ variant }: { variant: 'title' | 'row' | 'fab' | 'quota' }) {
  const quota = useAskQuota();
  const label = (
    <>
      <IcPlus />
      질문하기
    </>
  );
  if (variant === 'quota') return <AskQuotaLine quota={quota} compact />;
  if (variant === 'fab') return <AskFab quota={quota}>{label}</AskFab>;
  if (variant === 'title') return <AskAskButton quota={quota} className="btn p ask-btn-pc">{label}</AskAskButton>;
  return (
    <div className="list-top">
      <AskAskButton quota={quota} className="btn p ask-btn-pc">
        {label}
      </AskAskButton>
    </div>
  );
}

/** 컨설팅 배너(data-ad-kind="national-house")가 화면 아래 45% 안에 보이는 동안 true */
function useBannerInFabZone(): boolean {
  const [hit, setHit] = useState(false);
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    const inZone = new Set<Element>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) inZone.add(e.target);
          else inZone.delete(e.target);
        }
        setHit(inZone.size > 0);
      },
      // 화면 위쪽 55%는 빼고 아래 45%(떠 있는 단추가 있는 쪽)만 본다
      { rootMargin: '-55% 0px 0px 0px' },
    );
    const seen = new WeakSet<Element>();
    const scan = () => {
      document.querySelectorAll('[data-ad-kind="national-house"]').forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        io.observe(el);
      });
    };
    scan();
    // 목록을 받아 온 뒤 생기는 배너도 지켜본다(지워진 배너는 inZone 에서 뺀다)
    const mo = new MutationObserver(() => {
      scan();
      let changed = false;
      for (const el of inZone) {
        if (!el.isConnected) {
          inZone.delete(el);
          changed = true;
        }
      }
      if (changed) setHit(inZone.size > 0);
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, []);
  return hit;
}

function AskFab({ quota, children }: { quota: ReturnType<typeof useAskQuota>; children: React.ReactNode }) {
  const away = useBannerInFabZone();
  return (
    <AskAskButton quota={quota} className={`fab${away ? ' away' : ''}`}>
      {children}
    </AskAskButton>
  );
}
