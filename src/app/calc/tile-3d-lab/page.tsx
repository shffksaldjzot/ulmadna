// ──────────────────────────────────────────────
// 욕실 타일 3D 시험판(0단계) — /calc/tile-3d-lab
//
// 주소를 아는 사람만 보는 화면이다. 검색 제외(noindex)이고 사이트맵·메뉴·다른 화면 어디에도 링크하지 않는다.
// robots.ts 에 막는 줄을 넣지 않은 이유: 그 파일은 누구나 볼 수 있어 주소가 드러나고, 막으면 noindex 표시도 못 읽는다.
//
// 작성일: 2026년 12월 27일
// ──────────────────────────────────────────────
import type { Metadata } from 'next';
import './lab.css';
import TileLab from './TileLab';

export const metadata: Metadata = {
  title: '욕실 타일 3D 시험판',
  description: null,
  keywords: null,
  robots: { index: false, follow: false },
};

export default function Page() {
  return <TileLab />;
}
