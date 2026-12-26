-- ============================================================
-- 얼마드나 물어보기 — 글 보관 삭제(사용자에게는 삭제, 서버에는 보관·복구 가능)
-- 작성: 2026년 12월 26일
--
-- [실행 방법] Supabase 대시보드 > SQL Editor > 통째로 붙여 넣고 Run. 여러 번 실행해도 안전.
-- [순서] 이 SQL 먼저 → 사이트 배포 나중.
--   SQL만 먼저 돌려도 지금 사이트는 그대로 돈다(새 칸은 비어 있음).
--   반대로 배포를 먼저 하면 화면은 안 깨지지만 [삭제]를 누를 때 "지금은 삭제할 수 없어요"가 뜬다.
--
-- [삭제 표시 방식]
--   deleted_at 이 채워진 글 = 삭제된 글. 이때 status 는 반드시 'hidden' 이다(아래 제약·장치가 강제).
--   status 허용값(queued·answered·hidden)은 바꾸지 않는다. 그래서 숨김 글을 빼고 읽는 모든 곳
--   (목록·사이트맵·비슷한 질문·답변기·공개 읽기 정책)이 삭제 글도 저절로 뺀다.
-- ============================================================

-- 1. 칸 추가. 공개 열쇠에는 칸 단위 읽기 권한을 주지 않으므로 밖에서는 안 보인다
alter table public.ask_posts add column if not exists deleted_at          timestamptz null; -- 삭제한 시각(비어 있으면 살아 있는 글)
alter table public.ask_posts add column if not exists deleted_by          text        null; -- 누가: author(글쓴이) / admin(관리자)
alter table public.ask_posts add column if not exists deleted_prev_status text        null; -- 지우기 전 상태(복구 때 씀)
alter table public.ask_posts add column if not exists photos_archived_at  timestamptz null; -- 공개 사진을 비공개로 다 옮긴 시각(삭제 글인데 비어 있으면 아직 못 옮김)

-- 2. 값 제약
alter table public.ask_posts drop constraint if exists ask_posts_deleted_chk;
alter table public.ask_posts add constraint ask_posts_deleted_chk check (
  (deleted_at is null and deleted_by is null and deleted_prev_status is null)
  or (deleted_at is not null and status = 'hidden'
      and deleted_by is not null and deleted_by in ('author','admin')
      and deleted_prev_status is not null and deleted_prev_status in ('queued','answered','hidden'))
);

-- 3. 삭제 글이 되살아나지 않게 지키는 장치
--   답변기가 답을 쓰는 몇 분 사이에 글이 지워지면, 답변기가 마지막에 status='answered' 로 바꾼다.
--   그 값을 "지우기 전 상태"에만 적어 두고 글은 계속 가린다.
--   사진 칸이 바뀌면(가린 사본을 새로 올림) "아직 못 옮김"으로 되돌려 다시 옮기게 한다.
create or replace function public.ask_posts_keep_deleted()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.deleted_at is not null and new.deleted_at is not null then
    if new.status <> 'hidden' then
      new.deleted_prev_status := new.status;
      new.status := 'hidden';
    end if;
    if new.photos is distinct from old.photos then
      new.photos_archived_at := null;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.ask_posts_keep_deleted() from public, anon, authenticated;
drop trigger if exists ask_posts_keep_deleted_trg on public.ask_posts;
create trigger ask_posts_keep_deleted_trg before update on public.ask_posts
  for each row execute function public.ask_posts_keep_deleted();

-- 4. 관리자 삭제 목록·보관 기간 정리용 색인(삭제 글만 담아 작다)
create index if not exists ask_posts_deleted_idx on public.ask_posts (deleted_at) where deleted_at is not null;

-- 5. 공개 열쇠 읽기: 숨김·삭제 글에 딸린 답변·댓글도 안 보이게
--   지금까지 답변은 전부, 댓글은 글 상태와 무관하게 공개 열쇠로 읽을 수 있었다.
--   사이트는 서비스 열쇠로 읽으므로 화면에는 영향이 없다.
drop policy if exists ask_answers_public_read on public.ask_answers;
create policy ask_answers_public_read on public.ask_answers for select to anon, authenticated
  using (exists (select 1 from public.ask_posts p where p.id = ask_answers.post_id and p.status <> 'hidden'));
drop policy if exists ask_comments_public_read on public.ask_comments;
create policy ask_comments_public_read on public.ask_comments for select to anon, authenticated
  using (status = 'visible'
         and exists (select 1 from public.ask_posts p where p.id = ask_comments.post_id and p.status <> 'hidden'));
