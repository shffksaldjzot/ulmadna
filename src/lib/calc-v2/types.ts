/**
 * 홈 견적 계산기 v2 — 타입 모음
 *
 * 단가표(pricebook.json)는 scripts/calc-pricebook/build_pricebook.py 가 실제 견적 자료에서 만든다.
 * 사람이 손으로 고치지 않는다(고치려면 생성기를 고치고 다시 만든다).
 *
 * 작성: 2026년 12월 22일
 */

/** 등급 단추(기본·중급·고급) */
export type Grade = 'basic' | 'mid' | 'premium';
/** 연식 — 금액을 깎지 않고, 처음에 어떤 묶음을 켤지에만 쓴다 */
export type HousingType = 'under10' | 'ten20' | 'over20';

/** 금액식: 고정 금액 + 평당 금액 × 평형(원) */
export interface Amount {
  fixed: number;
  perPyeong: number;
}

/**
 * 값의 출처
 *  real  = 실제 견적 N건 중앙값
 *  fit   = 공정 합계에 맞춤
 *  ratio = 실제 견적에서 선택지 낱말이 적힌 묶음끼리의 중앙값 비율
 *  kept  = 기존 단가 유지(근거 부족)
 */
export interface PriceSource {
  kind: 'real' | 'fit' | 'ratio' | 'kept';
  n: number | null;
  thin: boolean | null;
  note: string;
}

/** 묶음 안에서 고르는 한 가지(선택지) */
export interface ChoiceOption {
  id: string;
  label: string;
  /** 작은 보조 글씨(브랜드·자재 예시) */
  hint?: string;
  /** 이 선택지의 금액(기본 금액을 대신함) */
  amount?: Amount;
  /** 기본 금액에 곱하는 배율 */
  factor?: number;
  /** 기본 금액에 더하는 금액 */
  add?: Amount;
  source?: PriceSource;
}

export interface Choice {
  label: string;
  /** 등급 단추를 누르면 따라 바뀌는 선택인가(공사 범위·여는 방식 같은 선택은 false) */
  gradeLinked: boolean;
  default: string;
  byGrade: Record<Grade, string> | null;
  options: ChoiceOption[];
}

/** 평형에서 자동으로 잡는 수량 규칙 */
export interface QtyAuto {
  /** 구간 규칙: upTo 평 이하이면 value, 마지막 줄(upTo 없음)은 그 위 전부 */
  steps?: { upTo?: number; value: number }[];
  /** 직선 규칙: fixed + perPyeong × 평 */
  fixed?: number;
  perPyeong?: number;
}

export interface Qty {
  id: string;
  label: string;
  unit: string;
  auto: QtyAuto;
  min: number;
  max: number;
  step: number;
  /** 한 개당 값. 선택지에 따라 다르면 { 선택지 id: 값 } */
  unitPrice: number | Record<string, number>;
  /** true = 자동 수량만큼은 기본 금액에 이미 들어 있다(바꾼 만큼만 더하고 뺀다) */
  inBase: boolean;
  /** inBase 일 때 기본 금액이 가정한 선택지 */
  baseChoice?: string;
  source?: PriceSource;
}

/** 포함 항목(끄면 빠짐) 또는 선택 항목(켜면 더함) */
export interface Extra {
  id: string;
  label: string;
  amount: Amount;
  /** true = 기본 금액에 들어 있는 항목(끄면 빠짐) */
  included: boolean;
  /** 해당 공정 견적 중 따로 적힌 비율(%) */
  rate: number;
  source?: PriceSource;
}

export interface Group {
  id: string;
  label: string;
  icon: string;
  /** 공정별 광고 자리(AD-P)가 쓰는 예전 묶음 이름 */
  adGroup: string;
  defaultOn: Record<HousingType, boolean>;
  base: Amount | null;
  baseSource?: PriceSource;
  choice: Choice | null;
  qty: Qty[];
  extras: Extra[];
  /** 근거 견적 수 */
  n: number;
}

export interface Pricebook {
  meta: {
    version: string;
    builtAt: string;
    period: [string, string];
    counts: { posts: number; estimates: number; full: number; clean: number; cleanHomes: number };
    overheadRate: number;
    overheadNote: string;
    rules: { minReal: number; minThin: number; extraRule: string };
    separateLines: { label: string; rate: number; median: number; n: number }[];
  };
  groups: Group[];
  removed: { old: string; option: string; to: string }[];
}

// ─── 사용자 입력 상태(저장·불러오기 대상) ───

export interface GroupState {
  id: string;
  enabled: boolean;
  /** 사용자가 직접 고른 선택지. 없으면 등급(또는 묶음 기본값)을 따른다 */
  choice?: string;
  /** 사용자가 직접 고친 수량만 들어 있다. 없으면 평형에서 자동 */
  qty: Record<string, number>;
  /** 사용자가 직접 켜고 끈 항목만 들어 있다. 없으면 기본값(포함 항목 = 켜짐, 선택 항목 = 꺼짐) */
  extras: Record<string, boolean>;
}

export interface EstimateInput {
  /** 입력 구조 판 번호 — 예전(v4) 저장분과 구분하는 표시 */
  v: 5;
  basic: {
    /** 공급 평형 */
    area: number;
    housingType: HousingType;
    grade: Grade;
  };
  groups: GroupState[];
}

// ─── 계산 결과 ───

export interface ProcessLine {
  id: string;
  name: string;
  amount: number;
  /** 공사비 중 비중(%) */
  percentage: number;
  /** 고른 것 요약(PDF·엑셀에 찍힘) */
  selectedOption: string;
  fieldBreakdown: { label: string; amount: number }[];
}

export interface EstimateOutput {
  /** 공사비 합(부가세 별도) */
  subtotal: number;
  /** 공과잡비·이윤 등 */
  overhead: number;
  overheadRate: number;
  /** 예상 금액 = 공사비 + 공과잡비·이윤 등 (부가세 별도) */
  total: number;
  /** 부가세 10% 가정 */
  vat: number;
  totalWithVat: number;
  perPyeong: number;
  processes: ProcessLine[];
  /** 올수리 상태일 때만: 검증 견적 약 절반이 든 범위 */
  range: { low: number; high: number } | null;
  /** 집 전체 공사 상태인가(범위 띠를 보여 줄 조건) */
  fullRemodel: boolean;
}

export type EstimateAction =
  | { type: 'SET_AREA'; payload: number }
  | { type: 'SET_HOUSING_TYPE'; payload: HousingType }
  | { type: 'SET_GRADE'; payload: Grade }
  | { type: 'TOGGLE_GROUP'; payload: string }
  | { type: 'SET_CHOICE'; payload: { groupId: string; choice: string } }
  | { type: 'SET_QTY'; payload: { groupId: string; qtyId: string; value: number } }
  | { type: 'SET_EXTRA'; payload: { groupId: string; extraId: string; on: boolean } }
  | { type: 'LOAD_INPUT'; payload: EstimateInput }
  | { type: 'RESET' };
