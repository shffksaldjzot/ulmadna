// 실제 견적 비교 모아 보기(/sise) — 카드 6장에 가운데 값과 건수만 (2026-12-22)
// 자료 파일만 읽는 정적 페이지. 숫자는 자료 값만.
import type { Metadata } from 'next';
import Link from 'next/link';
import Container from '@/components/layout/Container';
import SiteFooter from '@/components/layout/SiteFooter';
import SiseIcon from '@/components/sise/SiseIcon';
import SiseCard from '@/components/sise/SiseCard';
import { JsonLd, breadcrumbLd, SITE_URL } from '@/lib/seo/jsonld';
import { publishedPages, sise, ym } from '@/lib/sise/data';

export function generateMetadata(): Metadata {
  const pages = publishedPages();
  const sum = sise.meta.counts.full;
  return {
    title: '인테리어 비용 실제 견적 비교 — 올수리·욕실·샷시·시스템 에어컨 | 얼마드나',
    description: `집 전체 공사 실제 견적서 ${sum}장에서 ${pages.map(p => p.short).filter((v, i, a) => a.indexOf(v) === i).join('·')} 금액을 모았습니다. 가운데 값과 절반 범위, 내 견적 위치(부가세 별도).`,
    alternates: { canonical: `${SITE_URL}/sise` },
  };
}

export default function SiseIndex() {
  const pages = publishedPages();
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: '얼마드나', href: '/' }, { name: '실제 견적 비교' }])} />
      <main className="pb-10">
        <Container as="div" className="pt-4 max-w-[720px]! break-keep">
          <h1 className="t-page text-ink">실제 견적 비교</h1>
          <Link href="/sise/about" className="mt-1.5 inline-flex items-center gap-1.5 text-[13px] text-ink-2 hover:text-accent">
            <SiseIcon name="doc" className="w-4 h-4 text-brown" />
            집 전체 공사 실제 견적서 · {ym(sise.meta.period[1])} 갱신 · 부가세 별도
            <SiseIcon name="arrow" className="w-3.5 h-3.5" />
          </Link>
          <ul className="mt-4 grid grid-cols-2 lg:grid-cols-3 gap-3">
            {pages.map(p => (
              <li key={p.slug}>
                <SiseCard p={p} />
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-ink-2">카드 숫자 = 가운데 값</p>
          {/* 내 견적서 비교(2026-12-22) */}
          <Link
            href="/ask/new?report=1"
            className="mt-4 flex items-center gap-3 h-12 px-4 rounded-xl border border-accent bg-surface text-[15px] font-semibold text-accent hover:bg-accent/5"
          >
            <SiseIcon name="upload" className="w-5 h-5" />
            <span className="flex-1">견적서 올려서 공정별 비교</span>
            <SiseIcon name="arrow" className="w-4 h-4" />
          </Link>
        </Container>
      </main>
      <SiteFooter />
    </>
  );
}
