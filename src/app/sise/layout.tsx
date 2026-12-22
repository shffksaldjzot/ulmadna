// 실제 견적 비교(/sise) 레이아웃 — 계산기(/calc)와 같은 바탕·글꼴·상단바 (2026-12-22)
import SiteHeader from '@/components/layout/SiteHeader';

export default function SiseLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <link
        rel="stylesheet"
        href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css"
      />
      <div
        className="min-h-screen bg-bg text-foreground"
        style={{ fontFamily: "'Pretendard', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}
      >
        <SiteHeader />
        {children}
      </div>
    </>
  );
}
