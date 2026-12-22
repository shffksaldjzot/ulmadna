"use client";
// 내려받기 단추 옆 저장 · 카톡 보내기(2026-12-22) — 다시 찾아오게 하는 장치.
// 저장은 글 위·끝 책갈피와 같은 기능(blog-my toggleSaved)을 그대로 부르고, 카톡은 글 끝 공유 줄의 카카오 공유를 그대로 쓴다.
// 내려받기 단추(<p class="blog-dl">)는 글 md 에 있는 그대로 받아 같은 줄에 놓는다.
import { useEffect, useState } from "react";
import { isSaved, subscribeMyChange, toggleSaved } from "@/lib/blog-my";
import { track } from "@/lib/analytics";
import { BookmarkIcon } from "../LineIcons";
import { useKakaoShare } from "../ShareButtons";
import NxIcon from "./NxIcon";
import { NEXT_STEP_EVENT } from "./NextStepTracker";

export default function SaveKakao({ dlHtml, slug, category, url, title, description, image }: {
  dlHtml?: string;
  slug: string;
  category?: string;
  url: string;
  title: string;
  description?: string;
  image?: string;
}) {
  const [saved, setSaved] = useState(false);
  const kakao = useKakaoShare({ url, title, description, image });

  useEffect(() => {
    const sync = () => setSaved(isSaved(slug));
    sync();
    return subscribeMyChange(sync);
  }, [slug]);

  const onSave = () => {
    const next = toggleSaved(slug);
    setSaved(next);
    track("blog_save", { category: category ?? "none", on: next });
    track(NEXT_STEP_EVENT, { place: "save", slug, on: next });
  };
  const onKakao = () => {
    track(NEXT_STEP_EVENT, { place: "kakao", slug });
    kakao.share();
  };

  return (
    <div className="nx nx-dlrow">
      {dlHtml && <div className="nx-dlrow-dl" dangerouslySetInnerHTML={{ __html: dlHtml }} />}
      <button
        type="button"
        className={"nx-sq" + (saved ? " on" : "")}
        onClick={onSave}
        aria-pressed={saved}
        aria-label={saved ? "저장 취소" : "글 저장"}
      >
        <BookmarkIcon filled={saved} size={22} />
      </button>
      {kakao.ready && (
        <button type="button" className="nx-sq nx-sq-kakao" onClick={onKakao} aria-label="카카오톡으로 보내기">
          <NxIcon name="kakao" size={22} />
        </button>
      )}
    </div>
  );
}
