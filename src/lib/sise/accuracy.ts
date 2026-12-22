/**
 * 견적 계산기를 실제 견적서와 맞대 본 결과(공개용) — 2026-12-22
 *
 * 출처: docs/견적계산기_재설계_20261222/구현/검증표_구현후.md (실제 계산기 코드로 다시 잰 값, 만든 날 2026-12-22)
 *  - known  = "1. 공정을 알 때"의 새 계산기 열
 *  - first  = "2. 첫 화면 — 평형만 알고" 의 "새 계산기(기본 켜짐 전부 + 공과잡비·이윤 등)" 줄
 *  - bands  = "평형대별"의 새 계산기 열
 * 검증표를 다시 만들면 이 값도 그대로 옮겨 적는다(값을 고치거나 반올림하지 않는다).
 */
export const ACCURACY = {
  builtAt: '2026-12-22',
  /** 맞대 본 견적: 집 전체 공사 견적 259장(249집) */
  sample: { estimates: 259, homes: 249 },
  folds: 5,
  repeats: 3,
  known: { median: 15.7, within20: 58.9, low20: 17.2, high20: 23.9, bias: -0.0 },
  first: { estimates: 307, median: 21.3, within20: 48.1, low20: 15.5, high20: 36.4 },
  bands: [
    { label: '10평대', n: 14, median: 26.4 },
    { label: '20평대', n: 97, median: 15.3 },
    { label: '30평대', n: 122, median: 15.8 },
    { label: '40평대', n: 22, median: 15.5 },
    { label: '50평대 이상', n: 4, median: 12.5 },
  ],
} as const;
