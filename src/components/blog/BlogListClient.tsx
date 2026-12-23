"use client";

// ──────────────────────────────────────────────
// 블로그 목록 — 검색 + 카테고리 칩 + 자동 더보기
//
// 서버(page.tsx)에서 글 목록을 통째로 받아옵니다(65편, 본문은 없음).
// 그래서 검색·필터는 서버를 다시 부르지 않고 브라우저 안에서 즉시 끝납니다.
//
// 화면 규칙
//  - 아무것도 안 걸렀을 때: 맨 위 큰 카드(최신글) + 그 아래 11편 = 첫 화면 12편, 이후 12편씩 "더보기"
//    (2026-10-29: 예전 첫 화면 19편 → 휴대폰 목록이 1만 1천 px 넘게 길어서 12편으로 줄임)
//    화면에 아직 안 펼친 글도 검색엔진이 따라갈 수 있게, 그 글들의 링크는 숨긴 목록으로 HTML 에 남긴다
//  - 검색/칩을 쓴 순간: 큰 카드 없이 걸린 글 전부 한 번에 표시(더보기 없음)
//  - 2026-12-22: 격자 6번째 카드 뒤(PC 2줄·태블릿 3줄 뒤)에 도토리 인테리어 컨설팅 배너 1개(가로 한 줄 전체).
//    형아 지시 "컨설팅 배너·광고 띄워라" — 첫 화면(큰 카드·첫 줄)은 해치지 않게 중간에 둔다. 걸린 글이 6편 미만이면 안 넣음
//  - 2026-12-22(2차): 스크롤 자동 더보기(형아 "스크롤 내릴 때마다 자동 더보기"). 목록 끝이 화면 아래 600px 안에 오면
//    12편씩 자동으로 붙는다(글은 이미 다 받아 둬서 기다림·화면 튐 없음). "더보기" 단추는 관찰 기능이 없는 브라우저에서만.
//    글을 눌러 들어갔다가 뒤로 오면 불러온 개수·스크롤 위치를 되살린다(lib/listAutoMore).
// ──────────────────────────────────────────────

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { PostIndexItem } from "@/lib/blog";
import { BLOG_CATEGORIES } from "@/lib/blog-categories";
import { matchesQuery, normalizeKo } from "@/lib/blog-search";
import { PostCard, fmtDate } from "./PostCard";
// 검색창 돋보기 — 컬러 이모지 대신 단색 선 아이콘(2026년 10월 29일)
import { SearchIcon } from "./LineIcons";
import NationalHouseSlot from "@/components/ads/NationalHouseSlot";
import { restoreScroll, saveListState, takeListState, useAutoMore } from "@/lib/listAutoMore";

/** 첫 화면 격자에 깔리는 글 수(맨 위 큰 카드 1편은 따로라 첫 화면 합계 12편) */
const FIRST_GRID = 11;
/** 컨설팅 배너가 들어갈 자리 — 격자에서 이 수만큼 카드가 지난 뒤(2026-12-22) */
const HOUSE_AFTER = 6;
/** 한 번에 더 붙는 글 수(자동 더보기·예비 단추 같음) */
const PAGE_SIZE = 12;

export function BlogListClient({ posts }: { posts: PostIndexItem[] }) {
  const [q, setQ] = useState(""); // 검색창에 친 글자
  const [cat, setCat] = useState(""); // 고른 카테고리 id (빈 값 = 전체)
  const [visible, setVisible] = useState(FIRST_GRID); // 지금까지 펼친 글 수(큰 카드 제외)
  const [ready, setReady] = useState(false); // 주소창(URL) 값을 다 읽었는지

  // 주소창의 ?cat= / ?q= 를 화면에 반영.
  // 첫 진입 때 한 번 읽고, 뒤로가기(popstate) 때마다 다시 읽습니다.
  const readUrl = useCallback(() => {
    const sp = new URLSearchParams(window.location.search);
    setCat(sp.get("cat") ?? "");
    setQ(sp.get("q") ?? "");
  }, []);

  useEffect(() => {
    readUrl();
    // 글에서 뒤로 왔으면 불러온 개수·스크롤 위치를 되살린다
    const back = takeListState<{ visible: number; y: number }>("blog");
    if (back && back.visible > FIRST_GRID) setVisible(back.visible);
    if (back) restoreScroll(back.y);
    setReady(true);
    // 목록 안 뒤로가기(칩 기록) — 거르는 조건이 바뀌니 처음부터 다시 센다
    const onPop = () => {
      readUrl();
      setVisible(FIRST_GRID);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [readUrl]);

  // 검색어가 바뀌면 주소창만 조용히 갱신(replaceState).
  // 글자 한 자마다 방문기록을 쌓으면 뒤로가기가 지옥이 되므로 pushState는 안 씁니다.
  useEffect(() => {
    if (!ready) return;
    const sp = new URLSearchParams(window.location.search);
    const trimmed = q.trim();
    if (trimmed) sp.set("q", trimmed);
    else sp.delete("q");
    const qs = sp.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }, [q, ready]);

  // 칩을 누르면 방문기록에 남김(pushState) → 뒤로가기로 이전 카테고리로 돌아감
  const pickCat = (id: string) => {
    const next = cat === id ? "" : id; // 같은 칩 다시 누르면 해제
    setCat(next);
    setVisible(FIRST_GRID);
    const sp = new URLSearchParams(window.location.search);
    if (next) sp.set("cat", next);
    else sp.delete("cat");
    const qs = sp.toString();
    window.history.pushState(null, "", qs ? `?${qs}` : window.location.pathname);
  };

  // 검색어를 치고 있는 중인가 (칩을 링크로 낼지 버튼으로 낼지 가르는 기준)
  const searching = q.trim().length > 0;
  // 검색어나 칩 중 하나라도 쓰고 있으면 "거르는 중"
  const filtering = searching || cat.length > 0;

  // 실제로 화면에 보여줄 글 목록
  const filtered = useMemo(() => {
    if (!filtering) return posts;
    const query = q.trim();
    const hits = posts.filter(
      (p) => (!cat || p.cats.includes(cat)) && (!query || matchesQuery(query, p.hay))
    );
    if (!query) return hits; // 칩만 눌렀으면 최신순 그대로

    // 검색 결과 정렬 — 제목에 들어간 글이 먼저(더 정확한 답), 그다음 최신순.
    // (제목에 없고 태그·소제목에만 있는 글은 뒤로)
    return hits
      .map((p) => ({ p, inTitle: matchesQuery(query, normalizeKo(p.title)) ? 1 : 0 }))
      .sort((a, b) => b.inTitle - a.inTitle)
      .map((x) => x.p);
  }, [posts, q, cat, filtering]);

  // 거를 때는 전부 보여주고, 평소엔 맨 위 큰 카드 1편을 뺀 나머지를 잘라서 보여줌
  const gridPosts = filtering ? filtered : posts.slice(1, 1 + visible);
  const hasMore = !filtering && posts.length > 1 + visible;

  // 자동 더보기 — 목록 끝 표시가 화면 근처에 오면 12편 더. 다 펼치면(hasMore=false) 관찰을 멈춘다
  const endRef = useRef<HTMLDivElement>(null);
  const more = useCallback(() => setVisible((v) => Math.min(v + PAGE_SIZE, posts.length - 1)), [posts.length]);
  const auto = useAutoMore(endRef, ready && hasMore, more, [visible]);

  // 글을 눌러 들어갈 때 지금 상태를 적어 둔다(뒤로 오면 되살림)
  const remember = (e: React.MouseEvent) => {
    if (!(e.target as HTMLElement).closest("a")) return;
    saveListState("blog", { visible, y: window.scrollY });
  };

  return (
    <>
      {/* 검색창 — 안내문 없이 placeholder 한 줄로 */}
      <div className="blog-search">
        <span className="blog-search-icon" aria-hidden="true">
          <SearchIcon size={17} />
        </span>
        <input data-clarity-mask="true"
          type="search"
          className="blog-search-input"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setVisible(FIRST_GRID); // 검색어가 바뀌면 처음부터 다시 센다
          }}
          placeholder="어떤 공사가 궁금하세요? (예: 욕실 비용)"
          aria-label="블로그 글 검색"
        />
        {q && (
          <button
            type="button"
            className="blog-search-clear"
            onClick={() => {
              setQ("");
              setVisible(FIRST_GRID);
            }}
            aria-label="검색어 지우기"
          >
            ×
          </button>
        )}
      </div>

      {/*
        카테고리 칩 — 상황에 따라 성격이 바뀝니다.

        (1) 검색어를 안 쳤을 때  → 진짜 링크(<a>)로 카테고리 허브 페이지로 이동
            이유: 버튼으로 화면만 거르면 검색엔진은 링크가 없으니 허브 8장을 못 찾습니다.
                  첫 화면(검색어 없음)에서 링크로 그려야 크롤러가 그대로 따라 들어갑니다.
        (2) 검색어를 치는 중일 때 → 예전처럼 버튼(화면 안에서 거르기)
            이유: 애써 친 검색어를 두고 다른 페이지로 튕겨 보내면 흐름이 끊깁니다.
                  "욕실 + 34평"처럼 검색어와 주제를 겹쳐 좁히는 것도 이쪽이 자연스럽습니다.
      */}
      {searching ? (
        <div className="blog-chips" role="group" aria-label="카테고리">
          <button
            type="button"
            className={`blog-chip${cat === "" ? " on" : ""}`}
            aria-pressed={cat === ""}
            onClick={() => pickCat("")}
          >
            전체
          </button>
          {BLOG_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`blog-chip${cat === c.id ? " on" : ""}`}
              aria-pressed={cat === c.id}
              onClick={() => pickCat(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
      ) : (
        <div className="blog-chips" role="group" aria-label="카테고리">
          <Link href="/blog" className={`blog-chip${cat === "" ? " on" : ""}`}>
            전체
          </Link>
          {BLOG_CATEGORIES.map((c) => (
            <Link
              key={c.id}
              href={`/blog/category/${c.id}`}
              className={`blog-chip${cat === c.id ? " on" : ""}`}
            >
              {c.label}
            </Link>
          ))}
        </div>
      )}

      {/* 거르는 중엔 결과 수만 짧게 */}
      {filtering && filtered.length > 0 && <p className="blog-filter-count">{filtered.length}편</p>}

      {/* 결과 0건 — 견적 계산기로 안내 */}
      {filtering && filtered.length === 0 && (
        <p className="blog-search-empty">
          찾는 글이 없어요.{" "}
          <Link href="/">견적 계산기에서 바로 계산해보세요 →</Link>
        </p>
      )}

      {/* 피처 카드 — 최신글 크게 (거르는 중엔 숨김) */}
      {!filtering && posts.length > 0 && (
        <Link href={`/blog/${posts[0].slug}`} className="blog-featured" onClick={remember}>
          <div className="blog-featured-thumb">
            {posts[0].thumbnail ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={posts[0].thumbnail} alt={posts[0].title} />
            ) : (
              <span className="blog-card-noimg">얼마드나</span>
            )}
            {posts[0].postNo != null && <span className="blog-card-no">No.{posts[0].postNo}</span>}
          </div>
          <div className="blog-featured-body">
            <span className="blog-featured-badge">최신 글</span>
            {posts[0].tags.length > 0 && <span className="blog-card-tag">{posts[0].tags[0]}</span>}
            <h2>{posts[0].title}</h2>
            <p className="blog-featured-desc">{posts[0].description}</p>
            <span className="blog-card-date">
              {fmtDate(posts[0].date)} <span className="blog-readtime">· ⏱ {posts[0].readingTime}분</span>
            </span>
          </div>
        </Link>
      )}

      {gridPosts.length > 0 && (
        <div className={`blog-grid${hasMore ? " has-more" : ""}`} onClickCapture={remember}>
          {gridPosts.map((p, i) => (
            <Fragment key={p.slug}>
              <PostCard post={p} />
              {i === HOUSE_AFTER - 1 && gridPosts.length >= HOUSE_AFTER && (
                <div className="blog-house">
                  <NationalHouseSlot place="blog-list" wide />
                </div>
              )}
            </Fragment>
          ))}
        </div>
      )}

      {/* 목록 끝 표시 — 화면 근처에 오면 12편 자동 추가. 자리(아래 여백)는 늘 같아 붙을 때 화면이 튀지 않는다.
          자동이 안 되는 브라우저에서만 "더보기" 단추(예비) */}
      {hasMore && (
        <div className="blog-more" ref={endRef}>
          {!auto && (
            <button type="button" className="blog-more-btn" onClick={more}>
              더보기 <span className="blog-more-left">{posts.length - 1 - visible}편 남음</span>
            </button>
          )}
        </div>
      )}

      {/* 아직 안 펼친 글들의 링크 — 화면엔 안 보이고(hidden) HTML 에만 남겨 검색엔진이 따라가게 한다.
          Next 링크(Link) 대신 보통 <a>를 써서, 보이지 않는 링크까지 미리 읽기(prefetch)하는 일이 없게 했다 */}
      {hasMore && (
        <nav hidden aria-hidden="true">
          {posts.slice(1 + visible).map((p) => (
            <a key={p.slug} href={`/blog/${p.slug}`} tabIndex={-1}>
              {p.title}
            </a>
          ))}
        </nav>
      )}
    </>
  );
}
