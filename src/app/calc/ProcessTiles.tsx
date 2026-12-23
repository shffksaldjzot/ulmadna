// ──────────────────────────────────────────────
// 살아 있는 계산기 카드 — 홈(/)과 계산기 허브(/calc)가 같이 쓴다.
//
// 2026-09-15 형아 지시(디자인 통일 작업 A): 예전엔 공정 10개를 작은 타일로 나열해서
// 실제로 쓸 수 있는 3개(도배·미장·바닥재)와 준비 중 7개가 똑같은 무게로 보였다.
// 그래서 "지금 쓸 수 있는 것"만 크게 카드로 보여주고, 나머지는 회색 안내 한 줄로 뺐다.
// ──────────────────────────────────────────────

import Link from 'next/link';

/** 실제로 열려 있는 계산기 — 카드로 크게 보여준다(2026-10-03 타일 추가로 4개) */
const LIVE_CALCULATORS = [
  { name: '도배', href: '/calc/wallpaper', desc: '벽지 롤수와 비용' },
  // 2026-10-03 검색 노출: 카드 설명에 "몰탈 계산기"를 넣어 링크 글자가 핵심어를 담게 함
  { name: '미장', href: '/calc/mortar', desc: '몰탈 계산기 · 레미탈 포대수와 비용' },
  { name: '바닥재', href: '/calc/flooring', desc: '바닥재 수량과 비용' },
  // 2026-10-03 타일 계산기 추가 — 설명 글에 핵심어("타일 계산기")를 그대로 담는다
  { name: '타일', href: '/calc/tile', desc: '타일 계산기 · 박스 수와 시공비' },
  // 2026-10-28 전문가용 타일 물량 계산기 추가 — 금액 없이 배치도·온장/컷 장 수만
  { name: '타일 · 전문가용', href: '/calc/tile-pro', desc: '타일 물량 계산기 · 배치도와 컷 장 수' },
];

/** 아직 없는 공정 — 칸을 만들지 않고 회색 한 줄로만 안내 */
const COMING_SOON = ['조적', '방수', '커튼', '샷시', '욕실', '주방', '전기'];

/** from: 어느 화면의 카드인지(누른 횟수 측정용 — home · calc_hub) */
export default function ProcessTiles({ from = 'calc_hub' }: { from?: string }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="t-section text-ink">공정별 물량 계산기</h2>

      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3" aria-label="공정별 계산기">
        {LIVE_CALCULATORS.map((calc) => (
          <li key={calc.name}>
            <Link
              href={calc.href}
              // 어느 계산기를 눌렀는지(GA calc_card_click — 루트 DataTrack 이 보낸다, 2026-12-23)
              data-track="calc_card_click"
              data-track-place={`${from}:${calc.href.replace('/calc/', '')}`}
              data-track-from={from}
              data-track-process={calc.href.replace('/calc/', '').replace('-', '_')}
              className="flex flex-col gap-1 h-full rounded-card border border-line bg-surface px-5 py-4 hover:border-accent transition-colors"
            >
              <span className="t-body font-bold text-ink">{calc.name}</span>
              <span className="t-sub text-ink-2">{calc.desc}</span>
            </Link>
          </li>
        ))}
      </ul>

      <p className="t-sub text-ink-2">준비 중: {COMING_SOON.join(' · ')}</p>
    </section>
  );
}
