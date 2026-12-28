/**
 * 홈 견적 계산기 v2 — 타입 모음
 *
 * 단가표(pricebook.json)는 scripts/calc-pricebook/build_pricebook.py 가 실제 견적 자료에서 만든다.
 * 사람이 손으로 고치지 않는다(고치려면 생성기를 고치고 다시 만든다).
 *
 * 작성: 2026년 12월 22일
 */

/** 연식 — 금액을 깎지 않고, 처음에 어떤 묶음을 켤지에만 쓴다 */
/** 화면은 두 가지(under10 = 10년 미만, over20 = 10년 이상). ten20 은 예전 저장분 읽기용으로만 남는다(열 때 over20 으로 바뀜) */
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
 *  table = 업체 단가표(시스템 에어컨 — 2026-12-22 운영자가 준 자료)
 */
export interface PriceSource {
  kind: 'real' | 'fit' | 'ratio' | 'kept' | 'table';
  n: number | null;
  thin: boolean | null;
  note: string;
}

/** 묶음 안에서 고르는 한 가지(주요 선택)의 선택지. 이름은 실제 자재·제품 종류로 쓴다(평가 낱말 금지) */
export interface ChoiceOption {
  id: string;
  label: string;
  /** 작은 보조 글씨(브랜드·자재 예시) */
  hint?: string;
  /** 이 선택지의 금액(기본 상태 금액을 대신함) */
  amount?: Amount;
  /** 기본 상태 금액에 곱하는 배율 */
  factor?: number;
  /** 기본 상태 금액에 더하는 금액 */
  add?: Amount;
  source?: PriceSource;
}

export interface Choice {
  label: string;
  /** 처음 선택돼 있는 선택지(실제 견적에서 가장 흔한 것) */
  default: string;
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

/** 수량 입력 한 개의 모양(− 숫자 +) */
export interface QtySpec {
  unit: string;
  auto: QtyAuto;
  min: number;
  max: number;
  step: number;
}

/** 묶음 수준 수량(욕실 수, 에어컨 실내기 대수) */
export interface Qty extends QtySpec {
  id: string;
  label: string;
  /** 한 개당 값 */
  unitPrice: number;
  /** true = 자동 수량만큼은 기본 상태 금액에 이미 들어 있다(바꾼 만큼만 더하고 뺀다) */
  inBase: boolean;
  source?: PriceSource;
}

/**
 * 세부 항목 — 전부 켜고 끌 수 있다.
 * 기본 상태 금액이 있는 묶음: 기본 켜짐 항목은 그 금액에 이미 들어 있다(끄면 빠지고, 기본 꺼짐 항목을 켜면 더해진다).
 * 기본 상태 금액이 없는 묶음(항목 합): 켠 항목을 더한 값이 묶음 금액이다.
 */
export interface Extra {
  id: string;
  label: string;
  hint?: string;
  /** 항목 금액(수량이 있으면 한 개당 값) */
  amount: Amount;
  /** 주요 선택에 따라 값이 달라지는 항목: { 선택지 id: 금액 } */
  amountByChoice?: Record<string, Amount>;
  /** 처음에 켜져 있는가(그 공정 견적의 40% 이상에 따로 적힌 항목) */
  defaultOn: boolean;
  /** 해당 공정 견적 중 따로 적힌 비율(%) */
  rate: number;
  /** 줄 금액의 하위25%·상위25%(원, 근거 표시용) */
  p25?: number | null;
  p75?: number | null;
  /** 수량이 있는 항목(평형에서 자동, 고칠 수 있음) */
  qty?: QtySpec;
  /** 묶음 수량(id)만큼 곱하는 항목(에어컨 UV 기능: 실내기 대수 × 대당 값) */
  perQty?: string;
  /** 이 묶음이 켜져 있을 때만 의미가 있는 항목(예: 욕실 방수 → 욕실). 그 묶음이 꺼지면 계산하지 않고, 이 항목의 묶음이 꺼져 있으면 그 묶음 금액에 얹는다 */
  ridesWith?: string;
  source?: PriceSource;
}

/** 단가표 한 칸: 선택지 × 수량 × 평형 → 금액 */
export interface TableRow {
  choice: string;
  units: number;
  /** 이 평형 이하에서 쓰는 줄(없으면 그 위 전부). 같은 선택지·수량 안에서 작은 upTo 부터 찾는다 */
  upTo?: number;
  /** 원(부가세 별도) */
  price: number;
  /** 내역에 같이 적는 사양(예: "실외기 5HP") */
  spec: string;
}

/** 업체 단가표로 금액을 찾는 묶음(시스템 에어컨). 묶음 금액 = 표 한 칸 + 켠 세부 항목 */
export interface PriceTable {
  /** 표를 찾을 때 쓰는 묶음 수량 id(실내기 대수) */
  qtyId: string;
  /** 묶음 맨 아래 근거 한 줄 */
  basis: string;
  rows: TableRow[];
}

export interface Group {
  id: string;
  label: string;
  icon: string;
  /** 공정별 광고 자리(AD-P)가 쓰는 예전 묶음 이름 */
  adGroup: string;
  defaultOn: Record<HousingType, boolean>;
  /** 기본 상태 금액(공정 중앙값). 없으면 선택지 금액 또는 항목 합으로 계산 */
  total: Amount | null;
  totalSource?: PriceSource;
  choice: Choice | null;
  qty: Qty[];
  extras: Extra[];
  /** 업체 단가표 묶음이면 있다 */
  table?: PriceTable;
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
    rules: { minReal: number; minThin: number; defaultOnRate: number; minSkeleton: number };
    notes: string[];
    separateLines: { label: string; rate: number; median: number; n: number }[];
  };
  groups: Group[];
  removed: { old: string; option: string; to: string }[];
}

// ─── 사용자 입력 상태(저장·불러오기 대상) ───

export interface GroupState {
  id: string;
  enabled: boolean;
  /** 사용자가 직접 고른 선택지. 없으면 묶음의 기본 선택지 */
  choice?: string;
  /** 사용자가 직접 고친 수량만 들어 있다(묶음 수량·세부 항목 수량 공용, 열쇠 = 수량 id 또는 항목 id). 없으면 평형에서 자동 */
  qty: Record<string, number>;
  /** 사용자가 직접 켜고 끈 세부 항목만 들어 있다. 없으면 항목의 기본값 */
  extras: Record<string, boolean>;
  /** 연식이 켜고 끄는 묶음(철거·창호·설비)을 사용자가 직접 만졌다는 표시 — 연식을 바꿔도 그대로 둔다(2026-12-28) */
  touched?: true;
}

export interface EstimateInput {
  /** 입력 구조 판 번호 — 예전(v4) 저장분과 구분하는 표시 */
  v: 5;
  basic: {
    /** 공급 평형 */
    area: number;
    housingType: HousingType;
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
  | { type: 'TOGGLE_GROUP'; payload: string }
  | { type: 'SET_CHOICE'; payload: { groupId: string; choice: string } }
  | { type: 'SET_QTY'; payload: { groupId: string; qtyId: string; value: number } }
  | { type: 'SET_EXTRA'; payload: { groupId: string; extraId: string; on: boolean } }
  | { type: 'LOAD_INPUT'; payload: EstimateInput }
  | { type: 'RESET' };
