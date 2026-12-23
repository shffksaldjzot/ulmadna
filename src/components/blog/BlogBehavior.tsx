'use client';
// 블로그 글 행동 측정(2026-12-23) — 화면엔 안 그림.
//  1) 소제목 구역별 머문 시간(section_dwell, DwellTracker)
//  2) 본문 내려받기 단추(공정표 PDF 등, <p class="blog-dl"><a …>) 누른 것 → blog_pdf_download { slug, place: 파일 이름 }
import { useEffect } from 'react';
import DwellTracker from '@/components/analytics/DwellTracker';
import { clip, trackBh } from '@/lib/behavior';

export default function BlogBehavior({ slug }: { slug: string }) {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('.blog-dl a') as HTMLAnchorElement | null;
      if (!a) return;
      // 파일 이름만(확장자 뺌) — 예: /files/banself-schedule.pdf → banself-schedule
      const file = (a.getAttribute('href') || '').split('?')[0].split('/').pop()?.replace(/\.[a-z0-9]+$/i, '') || 'none';
      trackBh('blog_pdf_download', { slug, place: clip(file, 60) });
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [slug]);

  return <DwellTracker pageType="blog" slug={slug} root="article.blog-main" mode="h2" body=".blog-body" />;
}
