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

const n = (v: number) => v.toLocaleString('ko-KR');
const d = (s: string) => `${s.slice(0, 4)}.${s.slice(5, 7)}.${s.slice(8, 10)}`;
const pct = (v: number) => `${v.toFixed(1)}%`;

export const metadata: Metadata = {
  title: `얼마드나 견적 계산기는 어떻게 만들었나 — 실제 견적서 ${n(sise.meta.counts.estimates)}장, 오차 공개`,
  description: `실제 견적서 ${n(sise.meta.counts.estimates)}장·금액 항목 ${n(sise.meta.counts.lines)}줄로 만들었습니다. 집 전체 공사 견적 ${A.sample.estimates}장과 맞대 보면 견적 절반은 차이 ${pct(A.known.median)} 안, 나머지 절반은 그보다 큽니다.`,
  alternates: { canonical: `${SITE_URL}/sise/about` },
};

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

export default function SiseAbout() {
  const m = sise.meta;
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

          {/* 1) 무엇을 모았나 */}
          <Card title="무엇을 모았나" icon="doc">
            <ul className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[
                [n(m.counts.estimates), '실제 견적서', '장'],
                [n(m.counts.lines), '금액 적힌 항목', '줄'],
                [n(m.counts.full), '집 전체 공사', '장'],
              ].map(([v, l, u]) => (
                <li key={l} className="rounded-xl bg-bg py-3 px-1">
                  <span className="block text-[22px] font-extrabold leading-none text-brown tabular-nums">
                    {v}<span className="text-[13px] font-bold ml-0.5">{u}</span>
                  </span>
                  <span className="block mt-1.5 text-[12px] text-ink-2">{l}</span>
                </li>
              ))}
            </ul>
            <ul className="mt-3 flex flex-col gap-1.5 text-[14px] text-ink">
              <li className="flex items-center gap-2"><SiseIcon name="chart" className="w-4 h-4 text-ink-2" />수집 기간 {d(m.period[0])} ~ {d(m.period[1])}</li>
              <li className="flex items-center gap-2"><SiseIcon name="lock" className="w-4 h-4 text-ink-2" />이름·주소·단지명·업체명은 지우고 숫자만 씀</li>
              <li className="flex items-center gap-2"><SiseIcon name="doc" className="w-4 h-4 text-ink-2" />같은 견적서가 두 번 올라오면 한 번만 셈</li>
            </ul>
          </Card>

          {/* 2) 품목 × 평형대 건수 */}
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
                          <td key={c} className={`py-2 px-1 text-right ${v < 30 ? 'text-ink-2/50' : 'text-ink'}`}>{v}</td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[12px] text-ink-2">흐린 칸 = 30건 미만 · 비교 페이지는 30건 이상인 칸만 만듦</p>
          </Card>

          {/* 3) 계산기를 실제 견적과 맞대 본 결과 */}
          <Card title="계산기를 실제 견적과 맞대 보기" icon="calc">
            {/* 그림: 5묶음 → 4묶음으로 단가, 1묶음과 맞대 봄 → 차이를 줄 세운 가운데 */}
            <ol className="mt-4 flex flex-col gap-4">
              <li>
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map(i => (
                    <span key={i} className={`flex-1 h-9 rounded-lg flex items-center justify-center text-[12px] font-bold ${i < 4 ? 'bg-gold/40 text-brown' : 'bg-accent text-white'}`}>
                      {i < 4 ? '단가' : '맞대 봄'}
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-[14px] text-ink">
                  <b>1</b> 집 전체 공사 견적 {A.sample.estimates}장을 다섯 묶음으로 나눠, 네 묶음으로 단가를 맞추고 남은 한 묶음과 맞대 봄
                  <span className="block text-[12px] text-ink-2">묶음을 바꿔 {A.folds}번 · {A.repeats}회 반복 평균</span>
                </p>
              </li>
              <li>
                <div className="flex items-center gap-2 text-[13px] tabular-nums" aria-hidden="true">
                  <span className="h-8 px-3 rounded-lg bg-bg flex items-center">계산기 값</span>
                  <span className="text-ink-2">↔</span>
                  <span className="h-8 px-3 rounded-lg bg-bg flex items-center">견적서 합계</span>
                  <span className="text-ink-2">=</span>
                  <span className="h-8 px-3 rounded-lg bg-bg flex items-center font-bold">차이 %</span>
                </div>
                <p className="mt-2 text-[14px] text-ink"><b>2</b> 견적서마다 계산기 값이 실제 합계와 몇 % 다른지 구함</p>
              </li>
              <li>
                <div aria-hidden="true">
                  <div className="flex h-9 rounded-lg overflow-hidden text-[12px] font-bold">
                    <span className="flex-1 bg-gold flex items-center justify-center text-brown">차이 {pct(k.median)} 이하</span>
                    <span className="flex-1 bg-gold/25 flex items-center justify-center text-ink-2">그보다 큼</span>
                  </div>
                  <div className="relative h-5 text-[12px] text-ink-2">
                    <span className="absolute left-0 top-1">작은 차이</span>
                    <span className="absolute left-1/2 -translate-x-1/2 top-1 font-bold text-accent">가운데 {pct(k.median)}</span>
                    <span className="absolute right-0 top-1">큰 차이</span>
                  </div>
                </div>
                <p className="mt-2 text-[14px] text-ink">
                  <b>3</b> 차이를 작은 순으로 줄 세운 가운데가 <b className="text-accent">{pct(k.median)}</b> — 견적 절반은 차이 {pct(k.median)} 안, 나머지 절반은 그보다 큼
                </p>
              </li>
            </ol>

            {/* 낮게 / 20% 안 / 높게 */}
            <div className="mt-5">
              <div className="flex h-3 rounded-full overflow-hidden" aria-hidden="true">
                <span className="bg-gold/50" style={{ width: `${k.low20}%` }} />
                <span className="bg-gold" style={{ width: `${k.within20}%` }} />
                <span className="bg-accent/70" style={{ width: `${k.high20}%` }} />
              </div>
              <ul className="mt-2 grid grid-cols-3 text-[12px] text-ink-2 tabular-nums">
                <li>20% 넘게 낮게 <b className="block text-[16px] text-ink">{pct(k.low20)}</b></li>
                <li className="text-center">±20% 안 <b className="block text-[16px] text-ink">{pct(k.within20)}</b></li>
                <li className="text-right">20% 넘게 높게 <b className="block text-[16px] text-ink">{pct(k.high20)}</b></li>
              </ul>
            </div>

            <table className="mt-5 w-full text-[14px] tabular-nums">
              <thead>
                <tr className="text-[12px] text-ink-2">
                  <th className="text-left font-semibold py-2">경우</th>
                  <th className="text-right font-semibold py-2">견적</th>
                  <th className="text-right font-semibold py-2">차이 가운데</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-line">
                  <td className="py-2.5 text-ink">공정을 고른 뒤</td>
                  <td className="py-2.5 text-right text-ink-2">{A.sample.estimates}장</td>
                  <td className="py-2.5 text-right font-bold text-ink">{pct(k.median)}</td>
                </tr>
                <tr className="border-t border-line">
                  <td className="py-2.5 text-ink">평형만 고른 첫 화면</td>
                  <td className="py-2.5 text-right text-ink-2">{A.first.estimates}장</td>
                  <td className="py-2.5 text-right font-bold text-ink">{pct(A.first.median)}</td>
                </tr>
                {A.bands.map(b => (
                  <tr key={b.label} className={`border-t border-line ${b.n < 30 ? 'opacity-50' : ''}`}>
                    <td className="py-2.5 text-ink">{b.label}{b.n < 30 ? ' · 적음' : ''}</td>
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
                  <SiseIcon name="check" className="w-4 h-4 mt-[3px] text-accent" />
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
