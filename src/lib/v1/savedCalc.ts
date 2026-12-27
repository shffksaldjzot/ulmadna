// ──────────────────────────────────────────────
// 저장된 견적(saved_estimates) 가운데 "공정별 계산기 결과"의 모양과 판별
//
// 홈 견적은 input 에 basic·groups 를, 공정별 계산기 결과는 calc·d 를 담는다.
// /my-estimates 가 두 모양을 나눠 그릴 때 이 파일 하나만 본다.
//
// 작성일: 2026년 12월 27일
// ──────────────────────────────────────────────

const PROCESSES = ['wallpaper', 'flooring'] as const;
export type SavedCalcProcess = (typeof PROCESSES)[number];

export interface SavedCalcInput {
  calc: SavedCalcProcess;
  /** 결과 화면 주소의 d 값 — 계산 조건 전체 */
  d: string;
  /** 조건 요약 한 줄 */
  summary: string;
  /** 저장 당시 금액(원) */
  min: number;
  max: number;
  basic: { area: number; housingType: string };
}

/** DB 에서 읽은 input 이 공정별 계산기 결과인지. d 는 주소에 그대로 넣으므로 글자 종류까지 본다 */
export function isSavedCalcInput(v: unknown): v is SavedCalcInput {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    PROCESSES.includes(o.calc as SavedCalcProcess) &&
    typeof o.d === 'string' &&
    /^[A-Za-z0-9_-]+$/.test(o.d) &&
    typeof o.min === 'number' &&
    typeof o.max === 'number'
  );
}

/** 다시 여는 주소 */
export function savedCalcHref(v: SavedCalcInput): string {
  return `/calc/${v.calc}/result?d=${v.d}`;
}
