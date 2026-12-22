-- ============================================================
-- 얼마드나 물어보기 — 답변 알림톡(휴대폰 번호 신청·발송 기록)
-- 작성: 2026년 12월 22일 / 가지 feat/ask-notify
--
-- [아직 운영 DB에 적용하지 않음] 형아 OK 뒤에 적용한다.
--   적용 전에는 사이트 코드가 표를 못 찾아 "알림 기능 꺼짐"으로 조용히 동작한다.
--   여러 번 실행해도 안전하게(if not exists) 썼다.
--
-- [권한 원칙] 세 표 모두 서버(서비스 역할 열쇠)만 읽고 쓴다.
--   RLS 를 켜고 정책을 하나도 만들지 않는다 + anon·authenticated 권한을 전부 회수한다
--   → 공개 열쇠(브라우저)로는 번호를 읽지도 쓰지도 못한다.
-- ============================================================

-- ------------------------------------------------------------
-- 1. 답변 알림 신청(질문 1개당 1줄). 번호 전체는 이 표에만 있다.
-- ------------------------------------------------------------
create table if not exists public.ask_notify_subs (
  post_id      bigint primary key references public.ask_posts(id) on delete cascade,
  user_id      text not null,                                  -- 질문 쓴 회원(세션 회원 번호)
  phone        text not null check (phone ~ '^01[016789][0-9]{7,8}$'), -- 숫자만
  phone_last4  text not null check (phone_last4 ~ '^[0-9]{4}$'),   -- 화면·관리용은 이것만
  source       text not null default 'form' check (source in ('form','kakao')), -- 직접 입력 / 카카오 동의 번호
  created_at   timestamptz not null default now(),
  notified_at  timestamptz null,                               -- 알림을 보낸(또는 안전 모드로 건너뛴) 시각
  purge_after  timestamptz not null default (now() + interval '60 days') -- 이 시각이 지나면 줄째 지운다
);
create index if not exists ask_notify_subs_phone_idx on public.ask_notify_subs (phone, created_at desc);
create index if not exists ask_notify_subs_user_idx  on public.ask_notify_subs (user_id);
create index if not exists ask_notify_subs_purge_idx on public.ask_notify_subs (purge_after);

-- ------------------------------------------------------------
-- 2. 발송 기록 — (질문, 종류) 한 줄 = 한 번만 보내기. 번호는 뒤 4자리만.
-- ------------------------------------------------------------
create table if not exists public.ask_notify_log (
  id           bigserial primary key,
  post_id      bigint not null,
  kind         text not null check (kind in ('ai_answer','staff_reply')),
  -- held = 한국 시간 21:00~08:00 에 답이 달려 아침에 보낼 것(2026-12-22). 아침 크론이 held → pending → sent 로 바꾼다
  status       text not null default 'pending' check (status in ('pending','held','sent','dry','failed')),
  reason       text null,                                      -- sent / not_configured / http_error:400 …
  phone_last4  text null,
  message_id   text null,                                      -- 솔라피 메시지 번호(결과 조회용)
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (post_id, kind)
);
create index if not exists ask_notify_log_created_idx on public.ask_notify_log (created_at desc);
create index if not exists ask_notify_log_held_idx on public.ask_notify_log (created_at) where status = 'held';

-- ------------------------------------------------------------
-- 3. (추가 안 · 스위치 ASK_KAKAO_PHONE 꺼짐) 카카오 로그인 때 동의받은 번호
--    카카오 개발자 콘솔에서 전화번호 동의 항목을 켜고, 형아가 OK 했을 때만 쓰인다.
--    "답변 알림 받기" 칸의 기본값으로만 쓴다.
-- ------------------------------------------------------------
create table if not exists public.ask_account_phones (
  user_id     text primary key,
  phone       text not null check (phone ~ '^01[016789][0-9]{7,8}$'),
  updated_at  timestamptz not null default now()
);

-- ------------------------------------------------------------
-- 4. 권한: 서버만
-- ------------------------------------------------------------
alter table public.ask_notify_subs    enable row level security;
alter table public.ask_notify_log     enable row level security;
alter table public.ask_account_phones enable row level security;
revoke all on public.ask_notify_subs, public.ask_notify_log, public.ask_account_phones from anon, authenticated;
revoke all on sequence public.ask_notify_log_id_seq from anon, authenticated;

-- ------------------------------------------------------------
-- 5. 기한 지난 번호 지우기 — 사이트의 매일 크론(/api/cron/supabase-keepalive)이 같은 일을 한다.
--    SQL Editor 에서 손으로 돌릴 때: select public.ask_notify_purge();
-- ------------------------------------------------------------
create or replace function public.ask_notify_purge() returns int
language sql security definer set search_path = public as $$
  with d as (delete from public.ask_notify_subs where purge_after < now() returning 1)
  select count(*)::int from d;
$$;
revoke all on function public.ask_notify_purge() from public, anon, authenticated;

-- 확인용:
--   select count(*), min(created_at) from public.ask_notify_subs;
--   select status, count(*) from public.ask_notify_log group by 1;
