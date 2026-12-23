// 실제 견적 비교 — 품목 × 평형대 한 장(2026-12-22)
// 자료 파일(src/data/sise/sise.json)만 읽는 정적 페이지. 운영 DB를 읽거나 쓰지 않는다.
// 숫자는 모두 자료 값(scripts/sise/build_sise.py 가 실제 견적서에서 만든 것)만 쓴다.
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Container from '@/components/layout/Container';
import SiteFooter from '@/components/layout/SiteFooter';
import NationalHouseSlot from '@/components/ads/NationalHouseSlot';
import SiseHero from '@/components/sise/SiseHero';
import SiseIcon from '@/components/sise/SiseIcon';
import DwellTracker from '@/components/analytics/DwellTracker';
import { JsonLd, breadcrumbLd, SITE_URL } from '@/lib/seo/jsonld';
import {
  BAND_MIN, SISE_PUBLISHED, SISE_SCOPE, checkItems, getPublished, h1Of, isPublished, noteOf, pickCases, seoDescription, seoTitle, sise, won, ym,
} from '@/lib/sise/data';

export const dynamicParams = false;

export function generateStaticParams() {
  return SISE_PUBLISHED.map(s => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const hit = getPublished(slug);
  if (!hit) return {};
  const url = `${SITE_URL}/sise/${slug}`;
  return {
    title: seoTitle(hit.page),
    description: seoDescription(hit.page),
    alternates: { canonical: url },
    openGraph: { title: seoTitle(hit.page), description: seoDescription(hit.page), url, type: 'website' },
  };
}

const n = (v: number) => v.toLocaleString('ko-KR');

export default async function SisePageView({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const hit = getPublished(slug);
  if (!hit) notFound();
  const { page: p, related, calc, short } = hit;
  const h1 = h1Of(p);

  // 평형대 표: 20건 미만은 넣지 않는다. 막대 축은 표 안 칸들의 10~90% 범위 전체
  const bands = p.bands.filter(b => b.n >= BAND_MIN);
  const bMin = Math.min(...bands.map(b => b.p10));
  const bMax = Math.max(...bands.map(b => b.p90));
  const bp = (v: number) => ((v - bMin) / (bMax - bMin || 1)) * 100;
  const cases = pickCases(p);

  return (
    <>
      <JsonLd
        data={breadcrumbLd([
          { name: '얼마드나', href: '/' },
          { name: '실제 견적 비교', href: '/sise' },
          { name: h1 },
        ])}
      />
      <main className="pb-10" id="sise-main">
        <Container as="div" className="pt-4 max-w-[720px]! flex flex-col gap-3 break-keep">
          {/* 구역별 머문 시간(2026-12-23) — data-dwell 이 붙은 구역마다(화면엔 안 그림) */}
          <DwellTracker pageType="sise" slug={p.slug} root="#sise-main" mode="attr" />
          <div data-dwell="hero" data-dwell-title="분포·내 견적" style={{ display: 'contents' }}>
          <SiseHero
            slug={p.slug}
            h1={h1}
            crumb={p.band === 'all' ? short : `${short} ${p.bandLabel}`}
            scope={SISE_SCOPE[p.slug]}
            note={noteOf(p)}
            updated={ym(sise.meta.period[1]).replace(/^\d+년 /, '')}
            n={p.n}
            median={p.median}
            p10={p.p10}
            p25={p.p25}
            p75={p.p75}
            p90={p.p90}
            values={p.values}
            hist={p.hist}
            checks={checkItems(p)}
          />
          </div>

          {/* 4) 평형대별 */}
          {bands.length > 0 && (
            <section className="bg-surface rounded-card border border-line p-5 lg:p-6" data-dwell="bands" data-dwell-title="평형대별">
              <h2 className="t-section text-ink">평형대별</h2>
              <ul className="mt-2">
                {bands.map(b => {
                  const me = b.slug === p.slug;
                  const linked = !me && isPublished(b.slug);
                  const row = (
                    <div className={`grid grid-cols-[72px_1fr_64px] items-center gap-3 py-3 ${b.thin ? 'opacity-50' : ''}`}>
                      <div className="leading-tight">
                        <span className={`block text-[15px] ${me ? 'font-bold' : ''} text-ink`}>{b.label}</span>
                        <span className="block text-[12px] text-ink-2 tabular-nums">{b.n}건{b.thin ? ' 참고' : ''}</span>
                      </div>
                      <div className="relative h-2.5 rounded-full bg-bg">
                        <div className="absolute inset-y-0 rounded-full bg-gold/35" style={{ left: `${bp(b.p10)}%`, width: `${bp(b.p90) - bp(b.p10)}%` }} />
                        <div className="absolute inset-y-0 rounded-full bg-gold" style={{ left: `${bp(b.p25)}%`, width: `${bp(b.p75) - bp(b.p25)}%` }} />
                        <div className="absolute top-1/2 w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent border-2 border-white" style={{ left: `${bp(b.median)}%` }} />
                      </div>
                      <span className={`text-right text-[16px] font-bold tabular-nums ${linked ? 'text-accent' : 'text-ink'}`}>{n(b.median)}</span>
                    </div>
                  );
                  return (
                    <li key={b.band} className="border-t border-line first:border-t-0">
                      {linked ? <Link href={`/sise/${b.slug}`} aria-label={`${b.label} ${short} 실제 견적 비교`}>{row}</Link> : row}
                    </li>
                  );
                })}
              </ul>
              <p className="text-[12px] text-ink-2 text-right">가운데 값 · 만원</p>
            </section>
          )}

          {/* 5) 같이 적힌 항목 */}
          {p.includes.length > 0 && (
            <section className="bg-surface rounded-card border border-line p-5 lg:p-6" data-dwell="includes" data-dwell-title="같이 적힌 항목">
              <div className="flex items-center gap-x-3 gap-y-1 flex-wrap">
                <h2 className="t-section text-ink whitespace-nowrap">같이 적힌 항목</h2>
                <span className="flex items-center gap-1 text-[12px] text-ink-2">
                  <SiseIcon name="info" className="w-4 h-4" />
                  따로 적힌 비율 · 안 적혔다고 빠진 건 아님
                </span>
              </div>
              <ul className="mt-2">
                {p.includes.slice(0, 4).map(c => (
                  <li key={c.label} className="flex items-center justify-between gap-3 py-3 border-t border-line first:border-t-0">
                    <span className="text-[15px] text-ink">{c.label}</span>
                    <span className="text-[16px] font-bold text-ink tabular-nums">{c.rate}%</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* 6) 금액이 갈리는 이유 */}
          {p.factors.length > 0 && (
            <section className="bg-surface rounded-card border border-line p-5 lg:p-6" data-dwell="factors" data-dwell-title="금액이 갈리는 이유">
              <h2 className="t-section text-ink">금액이 갈리는 이유</h2>
              {p.factors.slice(0, 2).map(f => (
                <div key={f.label} className="mt-3">
                  <p className="text-[13px] font-semibold text-ink-2">{f.label}</p>
                  <ul>
                    {f.groups.map(g => (
                      <li key={g.label} className="flex items-center justify-between gap-3 py-3 border-t border-line first:border-t-0">
                        <span className="text-[15px] text-ink">
                          {g.label} <span className="text-[13px] text-ink-2">({g.n}건{g.thin ? ', 적음' : ''})</span>
                        </span>
                        <span className="text-[16px] font-bold text-ink tabular-nums">{n(g.median)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <p className="text-[12px] text-ink-2 text-right">가운데 값 · 만원</p>
            </section>
          )}

          {/* 7) 숫자만 남긴 사례 */}
          {cases.length > 0 && (
            <section className="bg-surface rounded-card border border-line p-5 lg:p-6" data-dwell="cases" data-dwell-title="숫자만 남긴 사례">
              <h2 className="t-section text-ink">숫자만 남긴 사례</h2>
              <ul className="mt-2">
                {cases.map((c, i) => (
                  <li key={i} className="py-3 border-t border-line first:border-t-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[13px] text-ink-2">{c.band} · {c.when}</span>
                      <span className="text-[16px] font-bold text-ink tabular-nums">{won(c.amount)}</span>
                    </div>
                    {c.lines.length > 1 && (
                      <p className="mt-1 text-[13px] text-ink-2 tabular-nums">
                        {c.lines.slice(0, 3).map(l => `${l.label} ${n(l.amount)}`).join(' · ')}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
              <p className="text-[12px] text-ink-2 text-right">만원 · 10만원 단위 반올림</p>
            </section>
          )}

          {/* 8) 이어 보기 */}
          <section className="bg-surface rounded-card border border-line px-5 lg:px-6 py-2" data-dwell="next" data-dwell-title="이어 보기">
            <ul>
              <li>
                <Link href={calc.href} className="flex items-center gap-3 min-h-[52px] text-[15px] font-semibold text-ink hover:text-accent">
                  <SiseIcon name="calc" className="w-5 h-5 text-brown" />
                  <span className="flex-1">{calc.label}</span>
                  <SiseIcon name="arrow" className="w-4 h-4 text-ink-2" />
                </Link>
              </li>
              {related.map(r => (
                <li key={r.href} className="border-t border-line">
                  <Link href={r.href} className="flex items-center gap-3 min-h-[52px] text-[15px] text-ink hover:text-accent">
                    <SiseIcon name="doc" className="w-5 h-5 text-brown" />
                    <span className="flex-1">{r.label}</span>
                    <SiseIcon name="arrow" className="w-4 h-4 text-ink-2" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <NationalHouseSlot place="sise" wide />
        </Container>
      </main>
      <SiteFooter />
    </>
  );
}
