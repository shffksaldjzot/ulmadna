-- ============================================================
-- 물어보기 글: 견적 금액 숫자를 통계에 써도 되는지(내 견적서 비교 1판) — 2026년 12월 22일
--
-- [왜]
--   "내 견적서 비교"로 올린 견적은 개인정보를 뺀 금액 숫자를 실제 견적 통계에 보탠다.
--   올리는 사람이 이를 켜고 끌 수 있게 글마다 동의 여부를 남긴다.
--   null = 이 칸이 생기기 전에 올라온 글(예전처럼 처리).
--   false 인 글은 집 PC 작업자(ASK_STATS_CONSENT=1)가 판독 결과를 통계 자료 폴더에 저장하지 않는다.
--
-- [실행]  Supabase SQL Editor 에 붙여 넣고 Run. 여러 번 실행해도 안전.
-- [순서]  이 SQL → 처리방침 반영 → 작업자 스위치 → 사이트 ASK_STATS_CONSENT_ON=1
-- ============================================================
alter table public.ask_posts add column if not exists stats_consent boolean null;

comment on column public.ask_posts.stats_consent is
  '견적 금액 숫자를 통계에 써도 되는지(올릴 때 고름). null=칸 생기기 전 글';
