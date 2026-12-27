// 욕실 타일 3D 시험판 — 3D와 정면 도면이 같이 쓰는 색 (2026년 12월 27일)

/** 강조색 — globals.css 의 --accent 와 같은 값(3D·캔버스는 CSS 변수를 못 읽어 따로 적는다) */
export const ACCENT = '#C0613A';
/** 줄눈 */
export const GROUT = '#8F857A';
/** 문 자리 */
export const DOOR = '#E6DBCB';
/** 조각 등급 색 — 0은 쓰지 않음, 1 노랑, 2·3 빨강 */
export const LEVEL_COLOR = ['', '#EBC64B', '#DD5145', '#DD5145'] as const;
/** 고를 수 있는 타일 색 */
export const TILE_COLORS = ['#FFFFFF', '#E9E2D6', '#CFCAC2', '#A9A39B', '#7F9A94', '#4B4744'];

/** 자른 장 색 — 타일 색에 모래색을 섞어 온장과 구분한다 */
export function cutColor(hex: string): string {
  const mix = (a: number, b: number) => Math.round(a * 0.62 + b * 0.38);
  const v = parseInt(hex.slice(1), 16);
  const s = 0xd9b98f;
  const ch = [16, 8, 0].map((k) => mix((v >> k) & 255, (s >> k) & 255).toString(16).padStart(2, '0'));
  return `#${ch.join('')}`;
}
