/**
 * 견적 계산기를 실제 견적서와 맞대 본 결과(공개용) — 2026-12-22
 *
 * 출처: docs/견적계산기_재설계_20261222/구현/검증표_구현후.md (실제 계산기 코드로 다시 잰 값, 만든 날 2026-12-22)
 *  - known  = "1. 공정을 알 때"의 새 계산기 열
 *  - first  = "2. 첫 화면 — 평형만 알고" 의 "새 계산기(기본 켜짐 전부 + 공과잡비·이윤 등)" 줄
 *  - bands  = "평형대별"의 새 계산기 열
 * 검증표를 다시 만들면 이 값도 그대로 옮겨 적는다(값을 고치거나 반올림하지 않는다).
 */
import v from '@/data/calc-v2/validation.json';

/*
 * 2026-12-22 배포 확인 때 고침: 계산기 "계산 근거" 화면과 숫자가 달라지지 않게, 전체 값(known·first)은
 * 계산기가 읽는 검증 파일(src/data/calc-v2/validation.json)을 그대로 읽는다. 평형대별 오차는 그 파일에 없어서
 * 검증표_구현후.md 의 값을 옮겨 적은 것이다.
 * first = 계산기 첫 화면(평형과 샷시 여부만 고름)의 값.
 */
export const ACCURACY = {
  builtAt: v.builtAt,
  /** 맞대 본 견적: 집 전체 공사 견적(장·집) */
  sample: { estimates: v.known.n, homes: v.known.homes },
  known: {
    median: v.known.medianError,
    low20: v.known.under20,
    high20: v.known.over20,
    within20: Math.round((100 - v.known.under20 - v.known.over20) * 10) / 10,
  },
  first: { estimates: v.first.n, median: v.first.medianError },
  bands: [
    { label: '10평대', n: 14, median: 26.4 },
    { label: '20평대', n: 97, median: 15.3 },
    { label: '30평대', n: 122, median: 15.8 },
    { label: '40평대', n: 22, median: 15.5 },
    { label: '50평대 이상', n: 4, median: 12.5 },
  ],
} as const;
