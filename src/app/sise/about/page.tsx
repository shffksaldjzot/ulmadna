// "이 숫자는 어떻게 만들었나"(/sise/about) — 모은 자료, 품목 × 평형대 건수, 계산기를 실제 견적과 맞대 본 결과(2026-12-22)
// 숫자는 자료 파일(src/data/sise/sise.json)과 검증표 값(src/lib/sise/accuracy.ts)만 쓴다.
import type { Metadata } from 'next';
import Link from 'next/link';
import Container from '@/components/layout/Container';
import SiteFooter from '@/components/layout/SiteFooter';
import SiseIcon from '@/components/sise/SiseIcon';
import { JsonLd, breadcrumbLd, SITE_URL } from '@/lib/seo/jsonld';
import { sise } from '@/lib/sise/data';
import { ACCURACY as A } from '@/lib/sise/accuracy';
import { getItemCount } from '@/lib/stats/estimateCount';

// 맨 위 두 숫자는 홈·물어보기와 같은 값(ask_stats, 매일 09:10 갱신)을 읽는다 — 1시간마다 다시 그림
export const revalidate = 3600;

/** 견적서 장수·세부 견적 항목 수: 홈과 같은 값, 못 읽으면 자료 파일 값 */
async function headline() {
  const c = await getItemCount();
  const fromDb = c.sheets != null;
  return {
    sheets: c.sheets ?? sise.meta.counts.estimates,
    items: fromDb ? c.items : sise.meta.counts.lines,
  };
}

const n = (v: number) => v.toLocaleString('ko-KR');
const d = (s: string) => `${s.slice(0, 4)}.${s.slice(5, 7)}.${s.slice(8, 10)}`;
const pct = (v: number) => `${v.toFixed(1)}%`;

export async function generateMetadata(): Promise<Metadata> {
  const h = await headline();
  return {
  title: `얼마드나 견적 계산기는 어떻게 만들었나 — 실제 견적서 ${n(h.sheets)}장, 오차 공개`,
  description: `실제 견적서 ${n(h.sheets)}장·세부 견적 항목 ${n(h.items)}건으로 만들었습니다. 집 전체 공사 견적 ${A.sample.estimates}장과 맞대 보면 견적 절반은 차이 ${pct(A.known.median)} 안, 나머지 절반은 그보다 큽니다.`,
  alternates: { canonical: `${SITE_URL}/sise/about` },
  };
}

function Card({ title, icon, children }: { title: string; icon: Parameters<typeof SiseIcon>[0]['name']; children: React.ReactNode }) {
  return (
    <section className="bg-surface rounded-card border border-line p-5 lg:p-6">
      <h2 className="flex items-center gap-2 t-section text-ink">
        <SiseIcon name={icon} className="w-5 h-5 text-brown" />
        {title}
      </h2>
      {children}
    </section>
  );
}

export default async function SiseAbout() {
  const m = sise.meta;
  const h = await headline();
  const cols = [['20', '20평대'], ['30', '30평대'], ['40', '40평대'], ['all', '전체']] as const;
  const k = A.known;
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: '얼마드나', href: '/' }, { name: '실제 견적 비교', href: '/sise' }, { name: '숫자를 만든 방법' }])} />
      <main className="pb-10">
        <Container as="div" className="pt-4 max-w-[720px]! flex flex-col gap-3 break-keep">
          <div className="px-1">
            <nav aria-label="현재 위치" className="text-[12px] text-ink-2 flex items-center gap-1">
              <Link href="/sise" className="hover:text-accent">실제 견적 비교</Link>
              <span aria-hidden="true">›</span>
              <span>숫자를 만든 방법</span>
            </nav>
            <h1 className="mt-1 text-[21px] lg:text-[24px] font-bold leading-snug text-ink">이 숫자는 어떻게 만들었나</h1>
            <p className="mt-1 text-[13px] text-ink-2">기준일 {d(m.builtAt)} · 부가세 별도</p>
          </div>

          {/* 1) 무엇을 모았나 — 주인공 숫자 두 개(휴대폰은 세로로 쌓고, sm 이상은 두 칸) */}
          <section aria-label="모은 자료" className="bg-surface rounded-card border border-line px-5 py-8 lg:py-10">
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-7 sm:gap-4 text-center">
              {[
                [n(h.sheets), '장', '실제 견적서'],
                [n(h.items), '건', '세부 견적 항목'],
              ].map(([v, u, l]) => (
                <li key={l} className="min-w-0">
                  <span className="inline-flex items-baseline gap-1 text-[44px] sm:text-[48px] lg:text-[56px] font-extrabold leading-none tracking-tight text-brown tabular-nums whitespace-nowrap">
                    {v}
                    <span className="text-[20px] sm:text-[22px] font-bold tracking-normal">{u}</span>
                  </span>
                  <span className="block mt-2.5 text-[14px] text-ink-2">{l}</span>
                </li>
              ))}
            </ul>
            <p className="mt-7 flex items-center justify-center gap-1.5 text-[13px] text-ink-2">
              <SiseIcon name="chart" className="w-4 h-4" />
              수집 기간 {d(m.period[0])} ~ {d(m.period[1])}
            </p>
          </section>

          {/* 2) 품목 × 평형대 건수 — 100건 넘는 칸만 한 단계 굵게 */}
          <Card title="품목·평형대별 견적 수" icon="window">
            <div className="mt-3 -mx-1 overflow-x-auto">
              <table className="w-full text-[13px] tabular-nums">
                <thead>
                  <tr className="text-ink-2">
                    <th className="text-left font-semibold py-2 px-1">품목</th>
                    {cols.map(([, l]) => <th key={l} className="text-right font-semibold py-2 px-1 whitespace-nowrap">{l}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {sise.table.map(t => (
                    <tr key={t.item} className="border-t border-line">
                      <td className="py-2 px-1 text-ink">{t.label}</td>
                      {cols.map(([c]) => {
                        const v = t.cells[c].n;
                        return (
                          <td key={c} className={`py-2 px-1 text-right text-ink ${v > 100 ? 'font-semibold' : ''}`}>{v}</td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* 3) 계산기를 실제 견적과 맞대 본 결과 — 결과 먼저 */}
          <Card title="계산기를 실제 견적과 맞대 보기" icon="calc">
            <p className="mt-5 text-[44px] lg:text-[52px] font-extrabold leading-none tracking-tight text-brown tabular-nums">
              {pct(k.median)}
            </p>
            <p className="mt-3 text-[14px] leading-relaxed text-ink">
              실제 견적 절반은 계산기 값과 이 안에서 차이 났어요. 나머지 절반은 그보다 컸어요.
            </p>

            {/* 세 구간 비율 그림(누르는 것 아님) — 얇은 띠 + 아래 숫자 */}
            <figure className="mt-6" aria-label={`20% 넘게 낮게 ${pct(k.low20)}, ±20% 안 ${pct(k.within20)}, 20% 넘게 높게 ${pct(k.high20)}`}>
              <div className="flex h-2 gap-[2px]" aria-hidden="true">
                <span className="bg-gold/50" style={{ width: `${k.low20}%` }} />
                <span className="bg-gold" style={{ width: `${k.within20}%` }} />
                <span className="bg-gold/50" style={{ width: `${k.high20}%` }} />
              </div>
              <figcaption className="mt-2 grid grid-cols-3 text-[12px] text-ink-2 tabular-nums">
                <span>20% 넘게 낮게<b className="block mt-0.5 text-[16px] text-ink">{pct(k.low20)}</b></span>
                <span className="text-center">±20% 안<b className="block mt-0.5 text-[16px] text-ink">{pct(k.within20)}</b></span>
                <span className="text-right">20% 넘게 높게<b className="block mt-0.5 text-[16px] text-ink">{pct(k.high20)}</b></span>
              </figcaption>
            </figure>

            <p className="mt-4 text-[12px] leading-relaxed text-ink-2">
              집 전체 공사 견적 {A.sample.estimates}장으로 확인. 단가를 맞출 때 쓰지 않은 견적과 맞대 봄.
            </p>

            <p className="mt-5 text-[13px] text-ink-2">어떤 공사를 하는지 알려 줄수록 실제와 가까워져요</p>
            <table className="mt-1 w-full text-[14px] tabular-nums">
              <thead>
                <tr className="text-[12px] text-ink-2">
                  <th className="text-left font-semibold py-2">경우</th>
                  <th className="text-right font-semibold py-2">견적</th>
                  <th className="text-right font-semibold py-2">차이 가운데</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-line">
                  <td className="py-2.5 text-ink">공사 범위까지 맞췄을 때</td>
                  <td className="py-2.5 text-right text-ink-2">{A.sample.estimates}장</td>
                  <td className="py-2.5 text-right font-bold text-ink">{pct(k.median)}</td>
                </tr>
                <tr className="border-t border-line">
                  <td className="py-2.5 text-ink">평형·샷시만 넣었을 때</td>
                  <td className="py-2.5 text-right text-ink-2">{A.first.estimates}장</td>
                  <td className="py-2.5 text-right font-bold text-ink">{pct(A.first.median)}</td>
                </tr>
                {A.bands.map(b => (
                  <tr key={b.label} className="border-t border-line">
                    <td className="py-2.5 text-ink">{b.label}</td>
                    <td className="py-2.5 text-right text-ink-2">{b.n}장</td>
                    <td className="py-2.5 text-right font-bold text-ink">{pct(b.median)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* 4) 맞지 않을 수 있는 경우 */}
          <Card title="맞지 않을 수 있는 경우" icon="info">
            <ul className="mt-3 flex flex-col gap-2 text-[14px] text-ink">
              {[
                '지역·아파트 연식은 반영하지 못함',
                '10평대·40평대 이상은 견적 수가 적음',
                '부분 공사는 집 전체 공사와 조건이 다름',
                '공사 전 견적 금액 — 공사 중 추가 비용은 들어 있지 않음',
              ].map(t => (
                <li key={t} className="flex items-start gap-2">
                  <SiseIcon name="info" className="w-4 h-4 mt-[3px] text-ink-2" />
                  {t}
                </li>
              ))}
            </ul>
          </Card>

          {/* 5) 갱신 */}
          <Card title="갱신" icon="chart">
            <p className="mt-3 text-[14px] text-ink">견적서가 늘면 다시 계산합니다 · 이 페이지 기준일 {d(m.builtAt)}</p>
          </Card>

          <Link href="/sise" className="flex items-center gap-3 min-h-[52px] px-5 rounded-card border border-line bg-surface text-[15px] font-semibold text-ink hover:border-accent">
            <SiseIcon name="chart" className="w-5 h-5 text-brown" />
            <span className="flex-1">실제 견적 비교</span>
            <SiseIcon name="arrow" className="w-4 h-4 text-ink-2" />
          </Link>
        </Container>
      </main>
      <SiteFooter />
    </>
  );
}
