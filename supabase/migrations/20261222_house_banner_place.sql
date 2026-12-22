-- ============================================================
-- 전국 고정 슬롯(도토리 인테리어 컨설팅 배너) 클릭 집계 — 자리별 종류 허용 — 2026년 12월 22일
--
-- [왜]
--   2026-12-22 확인: 11-04 SQL(20261104_house_banner_click.sql)이 운영 DB 에 적용돼 있지 않아
--   metrics_bump_contact 가 'house_incon' 을 "잘못된 kind" 로 거절 → 11-04 이후 배너 클릭이 0건으로 찍혔다.
--   이번에 배너 자리를 늘리면서(컨설팅 글 본문 중간·글 끝·홈·블로그 목록) 자리별로 나눠 세도록
--   종류 'house_incon_<자리>'(영문 소문자·숫자·하이픈 1~20자)도 받는다. 이 파일 하나로 11-04 SQL 을 대신한다.
--   표 구조는 바꾸지 않는다. 나머지 검사·동작은 원래와 똑같다.
-- ============================================================
create or replace function public.metrics_bump_contact(p_kind text, p_page text, p_region text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_kind is null or not (p_kind in ('phone','kakao','house_incon') or p_kind ~ '^house_incon_[a-z0-9-]{1,20}$') then
    raise exception 'metrics: 잘못된 kind %', p_kind using errcode = '22023';
  end if;
  -- 화면 경로: '/'로 시작하는 영문 소문자·숫자·하이픈·밑줄·슬래시 120자 이하, 또는 'unknown'
  if p_page is null or not (p_page = 'unknown' or p_page ~ '^/[a-z0-9/_-]{0,119}$') then
    raise exception 'metrics: 잘못된 page %', p_page using errcode = '22023';
  end if;
  perform public.metrics_check_common(p_region, 'unknown', 'direct');
  insert into public.contact_clicks_daily as t (day, kind, page, region, runs)
  values (public.metrics_kst_today(), p_kind, p_page, p_region, 1)
  on conflict (day, kind, page, region) do update set runs = t.runs + 1;
end $$;

-- 권한은 원래대로(서버 열쇠만 실행)
revoke all on function public.metrics_bump_contact(text, text, text) from public, anon, authenticated;
grant execute on function public.metrics_bump_contact(text, text, text) to service_role;
