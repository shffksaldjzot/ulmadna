// ─────────────────────────────────────────────────────────
// config.mjs — 실제 견적 자료 주간 갱신의 설정값(경로 · 멈춤 기준)
//
// 멈춤 기준의 근거(2026-12-27 되짚기): 판독 파일이 쌓인 시각으로 11-08부터 12-27까지를 주마다 잘라
// 생성기를 그대로 돌려 봤다(이웃한 주 7쌍, 4~5주 간격 2쌍). 옆에 적은 "관측"이 그때 나온 가장 큰 값이다.
//   자세한 표: C:\dotori\02_ulmadna\docs\단가표_자동갱신_20261227\
// ─────────────────────────────────────────────────────────

/** 견적 판독 자료(읽기만 한다). extracted/ 와 posts/ 가 들어 있는 곳 */
export const DATA_DIR = process.env.SISE_REFRESH_DATA || 'C:/dotori/02_ulmadna/selin_estimates/data';
/** 토리봇 텔레그램 보내기(ask_worker 의 build-stats·report 와 같은 것) */
export const NOTIFY = 'C:/dotori/09_moida09/scripts/notify-tori.mjs';
export const SITE = 'https://ulmadna.com';

/** 사이트가 읽는 자료 파일 — 이것만 커밋한다 */
export const FILES = {
  sise: 'src/data/sise/sise.json',
  rates: 'src/data/sise/report-rates.json',
  pricebook: 'src/data/calc-v2/pricebook.json',
  validation: 'src/data/calc-v2/validation.json',
};
/**
 * 시험 자료(물어보기 견적의 줄 이름이 그대로 들어 있다). 매번 새로 만들어 시험에는 쓰지만 커밋하지 않는다.
 * GitHub 저장소가 공개(public)라서, 이용자가 올린 견적 줄 글자를 사람 확인 없이 내보내지 않기 위해서다.
 * 운영 화면은 이 파일을 읽지 않는다(개발 서버 캡처와 시험만). 커밋하려면 true.
 */
export const FIXTURE = 'src/lib/ask/report/__fixtures__/ask-inputs.json';
export const COMMIT_FIXTURE = false;

/** 돌릴 단위 시험(이 자료를 읽는 것들) */
export const TESTS = [
  'src/lib/sise', 'src/lib/ask', 'src/lib/calc-v2',
  'src/lib/blog-process.test.ts', 'src/lib/blog-next-steps.test.ts', 'src/lib/url-params.test.ts',
];

export const LIMITS = {
  /** 견적서 수·올수리·통과 묶음·물어보기 수, 칸별 건수가 줄어도 되는 장수. 관측: 7주 동안 줄어든 칸 0 */
  countDrop: 0,
  /** 한 번에 견적서 수가 이만큼(%) 넘게 늘면 겹쳐 들어온 것인지 확인. 관측: 주 3.4% */
  countJumpPct: 15,
  /** 공개 중인 시세 칸의 가운데 값 변화(%). 관측: 주 2.4%, 5주 3.8% */
  publishedMedianPct: 6,
  /** 나머지 시세 칸(견적 비교 카드·블로그 박스가 씀)의 가운데 값 변화(%). 관측: 주 5.6%, 5주 4.6% */
  medianPct: 10,
  /** 시세 칸의 절반 범위 양 끝(25%·75% 지점) 변화(%). 관측: 주 6.8%, 5주 11.2% */
  rangePct: 15,
  /** 계산기 24·34·45평 첫 화면 합계 변화(%). 관측: 주 0.4%, 5주 0.5% */
  calcTotalPct: 3,
  /** 계산기 24·34평 묶음별 기본 금액 변화(%). 관측: 주 8.4%, 5주 6.7% */
  calcGroupPct: 15,
  /** 단가표 줄 하나의 변화(%) — 표본 30건 이상. 관측: 주 16.0%(주방 상판 차액 한 번만 52.6%) */
  pricePct: 25,
  /** 단가표 줄 하나의 변화(%) — 표본 30건 미만. 관측: 주 22.1%, 5주 44.9% */
  priceThinPct: 40,
  /** 줄 하나의 변화가 이 금액(원)보다 작으면 비율이 커도 넘어간다(만원 단위 반올림 때문) */
  priceMinWon: 50_000,
  /** 따로 적힌 비율(견적 비교 카드) 변화(%p). 관측: 주 3%p */
  ratePoint: 10,
  /** 계산기 오차(가운데 값)가 이만큼(%p) 넘게 나빠지면 멈춤. 관측: 주 0.7%p */
  errorPoint: 3,
  /** 결과 화면 범위 띠 배율(25%·75% 지점) 변화. 관측: 0.01 */
  bandRatio: 0.1,
};
