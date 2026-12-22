// ──────────────────────────────────────────────
// /ask — 물어보기 목록 화면 (시안 index.html)
//
// 서버에서 그린다(검색에 잡히게). 60초마다 새로 그린다(ISR) — 집컴이 답을 쓴 뒤
// /api/ask/revalidate 를 부르면 그 즉시 새로 그린다.
// 표가 아직 없거나 연결이 안 되면 빈 목록으로 그린다(500 아님).
//
// 구성: 머리(라벨·제목·부제·선) → 빅데이터 상자(숫자 있을 때만) → 검색·칩·카드·더 보기
//       → 모바일 떠 있는 "+ 질문하기", PC는 제목 오른쪽 + 목록 위 단추
//       → PC 오른쪽: "왜 얼마드나 AI인가" · 많이 본 질문 5
// 작성일: 2026년 10월 03일
// 2026-12-22: 빅데이터 숫자 옆 증가 표시를 홈과 같은 값으로 통일 — 늘었을 때만 표시, 줄어든 표시·"어제 대비" 글자는 뺌.
//   2차: 숫자 뒤 "건+" → "건", 증가 표시 "▲5" → "+5"(형아 지시).
//   3차: 숫자를 실제 견적서 수 그대로(예: 833건) — "+1,000" 규칙 폐지(운영자 결정).
//   4차: 큰 숫자를 견적서 수 → 세부 공정 데이터 수(금액 있는 세부 항목 줄, 예: 20,578건)로, 라벨 "오늘 기준 빅데이터 견적서" → "세부 견적 항목"(홈 숫자 이름과 같게).
// ──────────────────────────────────────────────
import type { Metadata } from 'next';
import Link from 'next/link';
import AskShell from '@/components/ask/AskShell';
import AskListClient from '@/components/ask/AskListClient';
import AskListActions from '@/components/ask/AskListActions';
import { titleWithCategory } from '@/lib/ask/constants';
import { countPosts, getStats, listPosts, popularPosts } from '@/lib/ask/server';
import CountUp from '@/components/CountUp';
import { getItemCount } from '@/lib/stats/estimateCount';
import { askHref, shortDate } from '@/lib/ask/format';

// [비용 — 2026년 11월 09일] 60초 → 3600초. 답·댓글·새 글 때는 /api/ask/* 가 revalidatePath 로 즉시 다시 그리므로
// 주기 재생성은 1시간이면 충분하다(60초일 때 봇 방문마다 다시 그려 버셀 ISR 쓰기가 늘었음).
export const revalidate = 3600;

const SITE = 'https://ulmadna.com';

export const metadata: Metadata = {
  title: '견적, 물어보세요 — 얼마드나 물어보기',
  description: '인테리어 견적서를 올리면 얼마드나 AI가 실제 견적서 자료로 통상 단가와 적정 여부를 답해요. 질문과 답은 모두 공개돼요.',
  alternates: { canonical: `${SITE}/ask` },
  openGraph: {
    title: '견적, 물어보세요 — 얼마드나 물어보기',
    description: '실제 견적서 자료로 답하는 인테리어 견적 질문 게시판',
    url: `${SITE}/ask`,
    type: 'website',
  },
};

export default async function AskListPage() {
  // 네 가지를 동시에 읽는다(하나가 실패해도 나머지는 그대로 — 각 함수가 빈 값으로 떨어짐)
  const [{ items, next }, total, stats, popular, itemCount] = await Promise.all([listPosts(), countPosts(), getStats(), popularPosts(5), getItemCount()]);

  return (
    <AskShell>
      {/* 2026-10-29 폴리싱 묶음 A: ask-list — 목록 화면에서만 강조색을 질문하기 단추 하나로 줄이는 꾸미기(ask.css) */}
      <main className="app ask-list">
        {/* 머리: 이 게시판이 무엇인지 한 줄. AI 표기와 데이터 근거를 숨기지 않는다 */}
        <div className="bhead">
          <div className="eyebrow">얼마드나 물어보기</div>
          <div className="h1row">
            <h1 className="t-page">견적, 물어보세요</h1>
            {/* PC 제목 오른쪽 질문하기(오늘 남은 질문이 0개면 눌리지 않음) */}
            <AskListActions variant="title" />
          </div>
          {/* 2026-10-29: 안내 4겹(소개문·알약 배너·남은 질문·로그인 안내) → 소개문 1줄 + 남은 질문 1줄.
              "실시간 아님 · 5~10분" 알약은 빼고 걸리는 시간만 소개문 끝에 붙였다(휴대폰 한 줄에 들어가게 짧게) */}
          <p className="lead">실제 견적서로 AI가 답해요 · 5~10분 걸려요</p>
          {/* 오늘 남은 질문 한 줄만(로그인 안내 작은 글자는 목록에선 뺌) */}
          <AskListActions variant="quota" />
          <hr />
        </div>

        {/* 오늘 기준 빅데이터 — 숫자가 있을 때만(집컴이 밤마다 넣는다) */}
        {stats && (
          <section className="why" aria-label="오늘 기준 빅데이터">
            <div className="big">
              <small>세부 견적 항목</small>
              <b><CountUp value={itemCount.items} suffix="건" /></b>
              {/* 2026-12-22 4차: 홈과 같은 세부 견적 항목 수(getItemCount, 1시간 캐시) — 늘었을 때만 "+5" */}
              {itemCount.itemsDelta > 0 && (
                <span className="tick" aria-label={`오늘 ${itemCount.itemsDelta}건 증가`}>+{itemCount.itemsDelta.toLocaleString()}</span>
              )}
            </div>
            <p className="line">
              지어낸 평균이 아니라 <b>비슷한 조건의 실제 견적서 범위</b>로 답해요
            </p>
            <div className="foot">
              <span>매일 아침 갱신{stats.updated ? ` · ${shortDate(stats.updated)}` : ''}</span>
            </div>
          </section>
        )}

        {/* 목록 위 줄: PC 질문하기 단추 하나 더(남은 수는 머리에 있음) */}
        <AskListActions variant="row" />

        <AskListClient initialItems={items} initialNext={next} total={total} />

        {/* PC 오른쪽: 이 게시판이 왜 다른지 + 많이 본 질문 */}
        <aside className="aside">
          <div className="card pc-only">
            <div className="ttl">왜 얼마드나 AI인가</div>
            <div className="t-sub" style={{ marginTop: 6, lineHeight: 1.6 }}>
              실제 인테리어 견적서를 매일 모아요. 질문하면 <b>비슷한 조건의 견적서 범위</b>로 답해요. 지어낸 평균이 아니에요.
            </div>
            <div className="t-sub" style={{ marginTop: 8, color: 'var(--ink-3)' }}>
              참고용 · 현장 실측 뒤 확정
            </div>
          </div>
          {popular.length > 0 && (
            <div className="card pc-only">
              <div className="ttl">많이 본 질문</div>
              <div className="rows" style={{ marginTop: 6 }}>
                {popular.map((p) => (
                  <Link key={p.id} href={askHref(p.slug)}>
                    {titleWithCategory(p.category, p.title)}
                    <small>조회 {p.view_count.toLocaleString()}</small>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </aside>
      </main>

      {/* 모바일: 떠 있는 질문하기 단추 */}
      <AskListActions variant="fab" />
    </AskShell>
  );
}
