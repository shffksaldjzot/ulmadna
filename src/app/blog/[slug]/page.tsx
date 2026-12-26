import type { Metadata } from "next";
import Link from "next/link";
import CalculatorCta from "@/components/blog/CalculatorCta";
// 글 끝 "이 글 보고 궁금한 게 있나요?" 물어보기 카드 (2026년 10월 03일)
import AskCta from "@/components/blog/AskCta";
import { CALCULATORS } from "@/lib/blog-calculators";
import ServiceCta from "@/components/blog/ServiceCta";
import { getService } from "@/lib/services";
import { notFound } from "next/navigation";
import { getPost, getAllSlugs, getAllPostMeta } from "@/lib/blog";
import { detectCategories, getCategory } from "@/lib/blog-categories";
import { INDEX_BOOST_SLUGS } from "@/lib/blog-index-boost";
import { BlogHeader } from "@/components/blog/BlogHeader";
import { SiteFooter } from "@/components/blog/SiteFooter";
import { PostEngagement } from "@/components/blog/PostEngagement";
import { BlogSpoilerInk } from "@/components/blog/BlogSpoilerInk";
import { ShareButtons } from "@/components/blog/ShareButtons";
import { Breadcrumbs } from "@/components/blog/Breadcrumbs";
import { PostTocSide } from "@/components/blog/PostTocSide";
import { PostActions } from "@/components/blog/PostActions";
// 누적 조회수·좋아요 숫자를 서버에서 한 번 읽어 넣는다(60초 캐시, 2026-10-27 Supabase 이전)
import { getCachedPostTotals } from "@/server/metrics/blogLike";
import { ViewTracker } from "@/components/blog/ViewTracker";
import { ReadMoreAtEnd, type ReadMoreCandidate, type ReadMoreCalc } from "@/components/blog/ReadMoreAtEnd";
// 같은 공정 비용 글 추천 + 본문 중간 관련 글 1개(2026년 10월 27일, 조회수 확대 전략 E)
import { pickSameProcessCostPosts, pickInlineRelated, insertInlineRelated } from "@/lib/blog-recommend";
import { InlineRelatedTracker } from "@/components/blog/InlineRelatedTracker";
// 대표 이미지(크기 고정) + 본문 그림 크기 붙이기(2026년 10월 29일, 화면 흔들림 줄이기)
import { BlogCover } from "@/components/blog/BlogCover";
import { addImgDims, imageSize } from "@/lib/blog-image";
import { AdsenseUnit } from "@/components/ads/AdsenseUnit";
import { ADSENSE_SLOTS } from "@/lib/ads/adsense";
// 공정 스폰서(AD-P)·본문 끝(AD-R) 광고 자리 — 광고 스위치 꺼짐이면 미리보기 말고는 안 그림(2026년 10월 29일)
import { BlogAdSlot } from "@/components/blog/BlogAdSlot";
import NationalHouseSlot from "@/components/ads/NationalHouseSlot";
import { splitAfterFirstH2, splitBeforeNextH2 } from "@/lib/blog-process";
import SiseBlogBox from "@/components/sise/SiseBlogBox";
import { SISE_BLOG_BOX } from "@/lib/sise/data";
// 글 안 "다음 걸음"(예산 칸·물어보기·견적 비교·저장·길잡이) — 글 주소별 설정은 lib/blog-next-steps.ts (2026-12-22)
// 계산기 길잡이 상자(조회 상위 비용 글, 2026-12-23) — 규칙은 같은 파일 guidePlacements
// 비용 글·하자 글 규칙(견적 비교·예산 칸·견적서 비교·하자 사진 물어보기·잔금·하자 길잡이, 2026-12-25) — 같은 파일 topicPlacements
import { nextStepsOf, markSlots, budgetTable, BUDGET_BASIS_N, guidePlacements, topicPlacements, bodyHasAsk } from "@/lib/blog-next-steps";
import { getPage, isPublished } from "@/lib/sise/data";
// 구역별 머문 시간·내려받기 클릭 측정(화면엔 안 그림, 2026-12-23)
import BlogBehavior from "@/components/blog/BlogBehavior";
import NextHtml, { NextPart, type NextCtx } from "@/components/blog/next/NextHtml";
import { NextStepTracker } from "@/components/blog/next/NextStepTracker";
// 도토리 인테리어 컨설팅 배너 자리 확대(2026-12-22 형아 지시 "컨설팅 배너·광고 띄워라"):
//   컨설팅 성격 글(cta consulting·하자/견적/계약/컨설팅/감리/분쟁 태그)은 본문 첫 소제목 단락 뒤에 1개 더,
//   모든 글은 글 맨 아래(지역 광고 자리 아래)에 있던 배너를 본문 끝 바로 뒤로 올림. 한 페이지 최대 2개.
import { isConsultingPost, splitAfterFirstParagraph } from "@/lib/ads/houseSlots";
import "../blog.css";

const SITE = "https://ulmadna.com";

export function generateStaticParams() {
  return getAllSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) return { title: "글을 찾을 수 없어요 — 얼마드나" };

  return {
    title: `${post.title} — 얼마드나`,
    description: post.description,
    // 비공개(draft) 글은 검색엔진이 수집하지 않도록 막습니다.
    // 주소를 아는 사람은 그대로 볼 수 있지만, 구글 검색 결과에는 안 뜹니다.
    ...(post.draft || post.noindex ? { robots: { index: false, follow: false } } : {}),
    alternates: {
      canonical: `${SITE}/blog/${post.slug}`,
      // 글 페이지에서도 RSS 구독 주소를 알림 (layout.tsx 설정이 덮어써지므로 여기도 명시)
      types: {
        "application/rss+xml": [{ url: `${SITE}/feed.xml`, title: "얼마드나 블로그" }],
      },
    },
    openGraph: {
      title: post.title,
      description: post.description,
      url: `${SITE}/blog/${post.slug}`,
      type: "article",
      images: post.thumbnail ? [{ url: post.thumbnail }] : undefined,
    },
  };
}

function fmtDate(d: string) {
  if (!d) return "";
  return d.replaceAll("-", ".");
}

/** "2026-07-01" → 숫자(밀리초). 날짜가 비었거나 이상하면 0 */
function toMs(d: string) {
  const t = Date.parse(d);
  return Number.isNaN(t) ? 0 : t;
}

const DAY = 24 * 60 * 60 * 1000;

export default async function BlogPost({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) notFound();

  // 누적 조회수·좋아요 — 서버가 그릴 때 1번만 읽는다(60초 캐시). 글 위·글 끝 PostActions 2개와
  // 조회수 표시가 이 값을 같이 받아 써서, 브라우저가 숫자를 따로 묻는 호출이 없다.
  // 실패하면 null → 조회수는 숨기고 좋아요는 0에서 시작.
  const totals = await getCachedPostTotals(post.slug).catch(() => null);

  const allPosts = getAllPostMeta();

  // 이 글이 속한 카테고리들 — 목록 페이지 칩과 똑같은 판정 함수를 다시 씁니다
  const myCats = detectCategories(post.title, post.tags);
  // 길잡이(브레드크럼)와 "주제 더 보기" 링크에 쓸 대표 카테고리 = 첫 번째로 걸린 것
  const primaryCat = myCats.length > 0 ? getCategory(myCats[0]) : undefined;

  // 이전 글 / 다음 글 — 목록은 최신(글 번호 큰 것)이 앞이라
  // 배열에서 뒤쪽(+1)이 더 예전 글 = "이전 글", 앞쪽(-1)이 더 최신 글 = "다음 글"
  const myIdx = allPosts.findIndex((p) => p.slug === post.slug);
  const prevPost = myIdx >= 0 ? allPosts[myIdx + 1] ?? null : null; // 더 예전 글
  const nextPost = myIdx > 0 ? allPosts[myIdx - 1] ?? null : null; // 더 최신 글

  // ──────────────────────────────────────────────
  // 관련글 — 점수를 매겨 위에서 4편
  //
  // [점수 재료]
  //  1) 태그 겹침 × 3   — 가장 확실한 신호. 같은 태그가 붙었으면 거의 같은 주제입니다.
  //  2) 카테고리 겹침 × 2 — 태그가 하나도 안 겹쳐도 "욕실끼리"는 묶여야 하니까.
  //  3) 최신 보너스 최대 1.5 — 점수가 비슷하면 최근 글을 먼저 보여줍니다.
  //
  // [최신 보너스를 "오늘"이 아니라 "가장 최근 글"을 기준으로 재는 이유]
  // 오늘 날짜를 쓰면 글 내용이 하나도 안 바뀌어도 빌드할 때마다 관련글이 흔들립니다.
  // 가장 최근 글을 0일로 두면, 새 글이 올라오기 전까지는 결과가 그대로입니다.
  //
  // [조회수는 왜 안 넣었나]
  // 조회수는 Upstash(외부 저장소)에 있고 이 페이지는 빌드 때 미리 만들어지는 정적 페이지라,
  // 빌드 순간의 숫자가 그대로 굳어버립니다. 게다가 빌드 기계에 열쇠(환경변수)가 없거나
  // 저장소가 잠깐 죽으면 빌드 자체가 흔들립니다. 얻는 것보다 잃는 게 커서 뺐습니다.
  // ──────────────────────────────────────────────
  const newestMs = allPosts.reduce((mx, p) => Math.max(mx, toMs(p.date)), 0);
  // 점수 매긴 전체 목록(자기 자신 제외) — "관련 글" 4편과 "이어서 볼 만한 글" 후보를
  // 같은 점수 계산을 한 번만 해서 나눠 쓴다(중복 계산 방지 + 두 섹션이 자연히 안 겹침)
  const scoredAll = allPosts
    .filter((p) => p.slug !== post.slug)
    .map((p) => {
      const sharedTags = p.tags.filter((t) => post.tags.includes(t)).length;
      const pCats = detectCategories(p.title, p.tags);
      const sharedCats = pCats.filter((c) => myCats.includes(c)).length;
      // 가장 최근 글로부터 며칠 지났나 → 180일이 지나면 보너스 0
      const ageDays = newestMs > 0 ? (newestMs - toMs(p.date)) / DAY : 0;
      const fresh = Math.max(0, 1.5 - ageDays / 120);
      return { p, cats: pCats, score: sharedTags * 3 + sharedCats * 2 + fresh };
    })
    .sort((a, b) => b.score - a.score || (a.p.date < b.p.date ? 1 : -1));
  const baseRelated = scoredAll.slice(0, 4).map((x) => x.p);

  // ──────────────────────────────────────────────
  // 색인 우선 글 끼워 넣기 — 이미 자리 잡은(=인기 글 대역) 글의 관련 글 슬롯 일부를
  // 구글에 덜 잡힌 글로 바꿔서, 그 글로 들어오는 내부 링크를 늘려줍니다.
  //
  // [왜 "GA 상위 30편" 대신 "발행 30일 지난 글"을 쓰나]
  // 이 페이지는 빌드 때 미리 만들어지는 정적 페이지라 GA 인증을 붙이면 매번 외부
  // API를 불러야 하고, 이 프로젝트엔 GA 서비스 계정 키도 없습니다(blog_pipeline
  // 리포트 봇 쪽에만 있음). 그래서 "발행된 지 30일이 지난 글 = 이미 어느 정도
  // 검색에 자리 잡았을 인기 글 대역"으로 근사해서 씁니다.
  // ──────────────────────────────────────────────
  const isEstablishedPost = (Date.now() - toMs(post.date)) / DAY > 30;
  let related = baseRelated;
  if (isEstablishedPost && myCats.length > 0) {
    const boostPicks = allPosts
      .filter((p) => p.slug !== post.slug)
      .filter((p) => INDEX_BOOST_SLUGS.includes(p.slug))
      .filter((p) => detectCategories(p.title, p.tags).some((c) => myCats.includes(c)))
      .filter((p) => !baseRelated.some((r) => r.slug === p.slug))
      .slice(0, 2); // 4칸 중 최대 2칸만 내준다
    if (boostPicks.length > 0) {
      related = [...boostPicks, ...baseRelated].slice(0, 4);
    }
  }

  // ──────────────────────────────────────────────
  // "이어서 볼 만한 글" 후보 — 2026년 10월 27일 개편(조회수 확대 전략 E)
  //   같은 공정의 비용 글을 먼저(lib/blog-recommend.ts), 모자라면 같은 공정의 다른 글,
  //   그래도 모자라면 예전 점수 순(태그·카테고리·최신) 글로 채워 최대 8편.
  //   위 관련 글(related) 4편과는 겹치지 않게 한다.
  //   실제 화면에 나올 3편은 클라이언트(ReadMoreAtEnd)가 "이미 본 글"을 뺀 뒤에 고른다
  //   (viewed 목록은 브라우저에만 있어서 서버는 알 수 없다)
  // ──────────────────────────────────────────────
  const relatedSlugs = new Set(related.map((r) => r.slug));
  const toCandidate = (p: (typeof allPosts)[number], cats: string[]): ReadMoreCandidate => ({
    slug: p.slug,
    title: p.title,
    thumbnail: p.thumbSmall ?? p.thumbnail, // 작은 칸이라 작은 썸네일(2026년 10월 29일)
    category: cats.length > 0 ? getCategory(cats[0])?.label ?? "" : "",
  });
  // 본문 중간 관련 글 1개 — 같은 공정 글 중 최근 28일 조회수 1위(관련 글 4편과는 겹치지 않게).
  // 글 끝 추천보다 먼저 골라서, 글 끝 추천에서는 이 글을 뺀다(같은 글이 두 번 나오지 않게).
  // 글 파일(md)은 그대로 두고 화면을 만들 때만 가운데 소제목 앞에 끼워 넣는다.
  const inlinePick = pickInlineRelated(post, allPosts, relatedSlugs);
  // 본문 <img> 에 원래 크기(width/height)·지연 로딩을 붙여, 그림이 뜰 때 글이 밀리지 않게 한다(2026년 10월 29일)
  // 다음 걸음 부품 자리 표시를 먼저 심어 둔다(아래에서 본문을 여러 덩어리로 나눠도 표시는 따라간다)
  // 계산기 길잡이 상자: 첫 소제목 단락에 컨설팅 배너(컨설팅 성격 글)나 실제 견적 분포 상자가 들어가는 글은
  // 둘째 소제목 단락부터 자리를 찾는다(배너와 상자 사이에 본문 한 구역 이상)
  const nearBanner = isConsultingPost(post) || !!SISE_BLOG_BOX[post.slug];
  const sisePage = (s: string) => (isPublished(s) ? getPage(s)?.n ?? null : null);
  const nextPlacements = [
    ...nextStepsOf(post.slug),
    ...guidePlacements(post, nearBanner, sisePage),
    ...topicPlacements(post, nearBanner, sisePage),
  ];
  const nextCtx: NextCtx | null =
    nextPlacements.length > 0
      ? {
          slug: post.slug,
          placements: nextPlacements,
          budget: nextPlacements.some((p) => p.part.kind === "budget")
            ? { table: budgetTable(), basisN: BUDGET_BASIS_N }
            : null,
          share: {
            url: `${SITE}/blog/${post.slug}`,
            title: post.title,
            description: post.description,
            image: post.thumbnail ? `${SITE}${post.thumbnail}` : undefined,
            category: primaryCat?.id,
          },
        }
      : null;
  const bodyHtml = markSlots(addImgDims(
    inlinePick
      ? insertInlineRelated(post.html, post.headings.length, inlinePick, primaryCat?.label ?? "")
      : post.html
  ), nextPlacements);
  // 본문 안에 물어보기가 놓인 글이면 글 끝 물어보기 카드를 빼서 한 번만 권한다(2026-12-26)
  const askInBody = bodyHasAsk(bodyHtml, nextPlacements);
  // 본문을 첫 소제목(h2) 뒤에서 둘로 나눈다 — 그 사이에 공정 스폰서 광고 자리(AD-P)를 끼운다.
  // 두 덩어리는 display:contents 로 감싸서, 나누기 전과 화면 배치가 똑같다(광고 자리가 비면 차이 없음).
  // 소제목이 없거나 전부 스포일러 상자 안이면 나누지 않는다(null).
  const bodyParts = splitAfterFirstH2(bodyHtml);
  // 컨설팅 성격 글이면 첫 소제목 "뒤 덩어리"를 그 단락 첫 문단 뒤에서 한 번 더 나눠 배너를 끼운다(2026-12-22)
  const midParts = bodyParts && isConsultingPost(post) ? splitAfterFirstParagraph(bodyParts[1]) : null;
  // 실제 견적 비교 분포 박스(2026-12-22) — 지정한 글만, 첫 소제목 단락이 끝나는 곳(다음 소제목 바로 앞)에 끼운다
  const siseBox = bodyParts ? SISE_BLOG_BOX[post.slug] : undefined;
  const tail = midParts ? midParts[1] : bodyParts?.[1] ?? "";
  const siseParts = siseBox ? splitBeforeNextH2(tail) : null;
  const tailHtml = (
    <>
      {siseParts && siseBox ? (
        <>
          <NextHtml html={siseParts[0]} ctx={nextCtx} />
          <SiseBlogBox slug={siseBox.slug} label={siseBox.label} />
          <NextHtml html={siseParts[1]} ctx={nextCtx} />
        </>
      ) : (
        <NextHtml html={tail} ctx={nextCtx} />
      )}
    </>
  );
  // 대표 이미지 원본 크기(모르면 undefined → 예전처럼 크기 없이 그림)
  const coverSize = post.thumbnail ? imageSize(post.thumbnail) : null;

  const endExclude = new Set(relatedSlugs);
  if (inlinePick) endExclude.add(inlinePick.slug);
  const sameProcess = pickSameProcessCostPosts(post, allPosts, endExclude, 8);
  const readMoreCandidates: ReadMoreCandidate[] = sameProcess.map((m) => toCandidate(m.p, m.cats));
  for (const x of scoredAll) {
    if (readMoreCandidates.length >= 8) break;
    if (endExclude.has(x.p.slug) || readMoreCandidates.some((c) => c.slug === x.p.slug)) continue;
    readMoreCandidates.push(toCandidate(x.p, x.cats));
  }

  // 글 끝 추천의 계산기 1칸 — 이 글에 계산기가 이미 매치돼 있으면 바로 아래 큰 카드(CalculatorCta)가
  // 그 자리를 맡으므로 넘기지 않는다(같은 계산기 안내 두 번 연속 방지). 매치가 없으면
  //   욕실·화장실 글 → 타일 계산기, 그 밖 → 공정별 계산기 모음(/calc)
  const readMoreCalc: ReadMoreCalc | undefined =
    post.calculator.length > 0
      ? undefined
      : myCats.includes("bath")
        ? { label: CALCULATORS.tile.label, href: CALCULATORS.tile.href }
        : { label: "공정별 계산기", href: "/calc" };

  // 본문 안에 "자주 묻는 질문" 소제목이 이미 있으면(2026년 10월 27일 발행 틀 개편 이후 글),
  // 글 아래쪽 FAQ 펼침 목록은 같은 질문을 두 번 보여주게 되므로 숨긴다(구조화 데이터는 그대로 유지).
  const bodyHasFaq = post.headings.some((h) => h.text.includes("자주 묻는 질문"));

  // (계산기가 매치된 글은 "이어서 볼 만한 글"에 계산기를 안 넣는다 — 바로 아래 CalculatorCta(variant="card")가
  //  이미 보여주고 있어서 같은 계산기 CTA가 2번 연속으로 나온다(검사관 지적, 2026-09-15). 위 readMoreCalc 참고)

  const articleLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: post.title,
    description: post.description,
    datePublished: post.date,
    // 시세를 갱신한 날이 있으면 그 날, 없으면 발행일 그대로
    dateModified: post.updated || post.date,
    image: post.thumbnail ? `${SITE}${post.thumbnail}` : undefined,
    author: { "@type": "Organization", name: "얼마드나" },
    publisher: { "@type": "Organization", name: "얼마드나" },
    mainEntityOfPage: `${SITE}/blog/${post.slug}`,
    // 어느 주제 묶음에 속한 글인지 (카테고리 허브와 짝을 맞춤)
    articleSection: primaryCat?.label,
  };

  // 검색엔진용 질문·답 데이터(FAQ 구조화 데이터).
  // 본문에 "자주 묻는 질문" 구역이 있으면 아래 화면의 질문 묶음을 숨기므로(bodyHasFaq),
  // 화면에 안 보이는 질문을 검색엔진에만 내보내지 않게 이 데이터도 같이 뺀다(2026-11-12).
  const faqLd =
    post.faq.length > 0 && !bodyHasFaq
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: post.faq.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        }
      : null;

  // 목차는 소제목이 3개 이상일 때만 (짧은 글은 오히려 지저분함)
  const showToc = post.headings.length >= 3;

  return (
    <div className="blog-scope">
      <BlogHeader />

      <div className="wrap blog-article">
        {/* 홈 > 블로그 > (카테고리) > 글 — 카테고리가 안 잡히면 그 칸은 건너뜀 */}
        <Breadcrumbs
          items={[
            { name: "얼마드나", href: "/" },
            { name: "블로그", href: "/blog" },
            ...(primaryCat
              ? [{ name: primaryCat.label, href: `/blog/category/${primaryCat.id}` }]
              : []),
            { name: post.title },
          ]}
        />

        {/* 화면엔 아무것도 안 그리고 "최근 본 글"에 이 글을 조용히 남기기만 함 */}
        <ViewTracker slug={post.slug} />

        {/* 큰 화면에서는 [본문 720px | 목차 236px] 두 칸, 좁은 화면에서는 그냥 세로 한 줄 */}
        <div className="blog-layout">
          <article className="blog-main">
            {/* 글 맨 위 띠 광고(AD-H) — 제목 위. 휴대폰 320×100 / PC 728×90, 블로그에서는 휴대폰에도 보임(2026-10-30) */}
            <BlogAdSlot id="AD-H" />
            <header className="blog-post-head">
              {/* 비공개(검토용) 글에만 보이는 표시 — 목록·검색에 안 나오는 상태임을 알려줍니다 */}
              {post.draft && (
                <p
                  style={{
                    margin: "0 0 12px",
                    padding: "8px 12px",
                    borderRadius: 8,
                    background: "#FEF3C7",
                    color: "#92400E",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  🔒 비공개 미리보기 — 목록·검색에 노출되지 않습니다
                </p>
              )}
              {post.tags.length > 0 && (
                <div className="blog-post-tags">
                  {post.tags.slice(0, 3).map((t) => (
                    <span key={t} className="blog-post-tag">{t}</span>
                  ))}
                </div>
              )}
              <h1>{post.title}</h1>
              <p className="blog-post-meta">
                {post.postNo != null && <>No.{post.postNo} · </>}
                {fmtDate(post.date)}
                {/* 시세를 갱신한 글에만 붙음 — 아직 안 고친 글은 아예 안 나옴 */}
                {post.updated && <> · 마지막 업데이트: {fmtDate(post.updated)}</>}
                <span className="blog-readtime-badge">⏱ 읽는 데 {post.readingTime}분</span>
              </p>
              {/* 저장(북마크) / 좋아요 — 제목 아래, 글 끝에도 같은 줄이 한 번 더 나옴 */}
              <PostActions slug={post.slug} category={primaryCat?.id} initialLikes={totals?.likes ?? 0} />
            </header>

            {/* 대표 이미지 — 원본 크기(가로·세로)를 미리 알려 줘서 그림이 뜰 때 본문이 안 밀리게(2026년 10월 29일) */}
            {post.thumbnail && (
              <BlogCover
                src={post.thumbnail}
                alt={post.title}
                width={coverSize?.width}
                height={coverSize?.height}
              />
            )}

            {/* 모바일 목차 — 본문 위, 기본은 접힘(자리를 안 잡아먹게) */}
            {showToc && (
              <details className="blog-toc blog-toc-mobile">
                <summary className="blog-toc-title">이 글의 목차</summary>
                <ol>
                  {post.headings.map((h) => (
                    <li key={h.id}>
                      <a href={`#${h.id}`}>{h.text}</a>
                    </li>
                  ))}
                </ol>
              </details>
            )}

            {/* 공정 계산기가 매치되는 글이면 목차 아래에 미니 배너 (2026-09-09 형아 지시)
                여러 계산기가 걸리면(도배+바닥재 글 등) 전부 보여준다 (2026-09-11: 배열로 개편) */}
            {post.calculator.map((key) => (
              <CalculatorCta key={key} calculator={key} variant="mini" />
            ))}

            {bodyParts ? (
              <div className="blog-body">
                <NextHtml html={bodyParts[0]} ctx={nextCtx} />
                {/* 첫 소제목 바로 뒤 — 이 글 공정의 스폰서 자리(공정 없음이면 안 그림)
                    인테리어 총론 글(판정 "토탈")은 토탈 인테리어 스폰서(AD-T) 자리 (2026-10-29) */}
                {post.process.total ? (
                  <BlogAdSlot id="AD-T" />
                ) : (
                  <BlogAdSlot id="AD-P" process={post.process.process} />
                )}
                {midParts ? (
                  <>
                    <NextHtml html={midParts[0]} ctx={nextCtx} />
                    {/* 컨설팅 성격 글 — 첫 소제목 단락의 첫 문단 뒤 전국 고정 배너(2026-12-22) */}
                    <NationalHouseSlot place="blog-mid" wide />
                    {tailHtml}
                  </>
                ) : (
                  tailHtml
                )}
              </div>
            ) : (
              <div className="blog-body"><NextHtml html={bodyHtml} ctx={nextCtx} /></div>
            )}
            {/* 본문 중간 관련 글 링크 클릭 추적(화면엔 안 그림) */}
            <InlineRelatedTracker />
            {/* 글 안 다음 걸음 링크 누른 횟수(GA next_step_click) — 부품 있는 글만 */}
            {nextCtx && <NextStepTracker slug={post.slug} />}
            {/* 소제목 구역별 머문 시간 · 내려받기 단추 클릭(GA) — 모든 글 */}
            <BlogBehavior slug={post.slug} />
            {/* 스포일러 캔버스 효과(점진적 향상) — .blog-spoiler 강화 */}
            <BlogSpoilerInk />

            {/* 전국 고정 슬롯(AD-N) — 본문 끝 바로 뒤(2026-12-22: 글 맨 아래 지역 광고 자리 아래에서 여기로 올림).
                전국 어디서나 도토리 인테리어 컨설팅 배너(끄기: config.ts NATIONAL_HOUSE_ENABLED) */}
            <NationalHouseSlot place="blog-end" wide />

            {/* 본문 끝 — "이 글 보고 궁금한 게 있나요?" 물어보기 카드(이어서 볼 글 앞, 2026년 10월 03일)
                누르면 이 글을 맥락으로 붙인 질문하기 화면(/ask/new?from=글주소)으로 간다.
                본문 안에 물어보기가 이미 있는 글은 그리지 않는다(카드에 딸린 휴대폰 떠 있는 단추도 함께, 2026-12-26) */}
            {!askInBody && <AskCta slug={post.slug} />}

            {/* 본문(글 자체)이 끝나는 지점 — 스크롤이 여기 들어오면 "이어서 볼 만한 글"이 뜸 */}
            <ReadMoreAtEnd candidates={readMoreCandidates} calc={readMoreCalc} />

            {/* 본문 끝 — 다 읽은 사람에게 "그래서 우리 집은?" 계산기 카드 (계산기별로 하나씩) */}
            {post.calculator.map((key) => (
              <CalculatorCta key={key} calculator={key} variant="card" />
            ))}

            {/* 계산기 카드 아래 — "직접 제작·시공" 서비스 카드 1장(글에 매치된 서비스가 있을 때만) */}
            {post.cta && getService(post.cta) && <ServiceCta service={getService(post.cta)!} />}

            {/* 본문 끝 큰 광고 자리(AD-R) — 계산기·서비스 카드 아래, 저장/좋아요 위 */}
            <BlogAdSlot id="AD-R" />

            {/* 글 맨 아래 띠 광고(AD-F) — AD-R 아래. 휴대폰 320×50 / PC 728×90(2026-10-30) */}
            <BlogAdSlot id="AD-F" />

            {ADSENSE_SLOTS.blogInArticle && (
              <div className="blog-ad">
                <AdsenseUnit slot={ADSENSE_SLOTS.blogInArticle} format="fluid" layout="in-article" />
              </div>
            )}

            <PostEngagement slug={post.slug} initialViews={totals?.views ?? null} />

            {/* 글 끝 — 위와 같은 저장/좋아요 액션을 한 번 더 (다 읽고 나서도 바로 누를 수 있게) */}
            <div className="blog-actions-end">
              <PostActions slug={post.slug} category={primaryCat?.id} initialLikes={totals?.likes ?? 0} />
            </div>

            <ShareButtons
              slug={post.slug}
              url={`${SITE}/blog/${post.slug}`}
              title={post.title}
              description={post.description}
              image={post.thumbnail ? `${SITE}${post.thumbnail}` : undefined}
            />

            {/* 글 끝 다음 걸음(길잡이 띠 등) — 공유 줄 아래, 자주 묻는 질문 앞 */}
            {nextCtx &&
              nextPlacements.map((pl, i) => (pl.at === "end" ? <NextPart key={i} ctx={nextCtx} index={i} /> : null))}

            {post.faq.length > 0 && !bodyHasFaq && (
              <section className="blog-faq">
                <h2>자주 묻는 질문</h2>
                {post.faq.map((f, i) => (
                  <details key={i} className="blog-faq-item">
                    <summary>{f.q}</summary>
                    <p>{f.a}</p>
                  </details>
                ))}
              </section>
            )}

            <aside className="blog-cta">
              <div className="blog-cta-txt">
                <strong>우리집은 얼마 들까?</strong>
                <span>로그인·개인정보 없이 1분 만에 공정별 예상 견적을 확인하세요.</span>
              </div>
              <div className="blog-cta-btns">
                {/* 🔴 예전엔 계산기 종류와 무관하게 도배 계산기 링크가 하드코딩돼 있었다(버그).
                    이제 이 글에 매치된 계산기(CALCULATORS[key])를 그대로 써서, 바닥재 글에서
                    "도배 물량 계산기" 버튼이 뜨는 일이 없게 고쳤다. 여러 개면 버튼도 여러 개. */}
                {post.calculator.map((key) => {
                  const info = CALCULATORS[key];
                  return (
                    <Link key={key} href={info.href} className="blog-cta-btn blog-cta-btn-calc">
                      {info.label} →
                    </Link>
                  );
                })}
                <Link href="/" className="blog-cta-btn">무료 견적 내보기 →</Link>
              </div>
            </aside>

            <script
              type="application/ld+json"
              dangerouslySetInnerHTML={{ __html: JSON.stringify(articleLd) }}
            />
            {faqLd && (
              <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }}
              />
            )}

            {related.length > 0 && (
              <section className="blog-related">
                <h2>이런 글도 있어요</h2>
                <div className="blog-related-list">
                  {related.map((r) => (
                    <Link key={r.slug} href={`/blog/${r.slug}`} className="blog-related-card">
                      {r.thumbnail && (
                        // 작은 썸네일(480px webp) + lazy — 원본 1080px 을 94px 칸에 쓰던 것을 바꿈(2026년 10월 29일).
                        // lazy 라서 다른 화면이 이 글을 미리 읽을 때 이 그림들까지 미리 받지 않는다.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={r.thumbSmall ?? r.thumbnail} alt={r.title} width={480} height={288} loading="lazy" decoding="async" />
                      )}
                      <span className="blog-related-title">{r.title}</span>
                    </Link>
                  ))}
                </div>
                {/* 같은 주제 글 전체로 가는 문 */}
                {primaryCat && (
                  <Link href={`/blog/category/${primaryCat.id}`} className="blog-related-more">
                    {primaryCat.label} 글 전체 보기 →
                  </Link>
                )}
              </section>
            )}

            {/* 이전 글 / 다음 글 — 다 읽고 바로 옆 글로 넘어가게 */}
            {(prevPost || nextPost) && (
              <nav className="blog-prevnext" aria-label="이전 글 다음 글">
                {prevPost ? (
                  <Link href={`/blog/${prevPost.slug}`} className="blog-pn blog-pn-prev">
                    <span className="blog-pn-label">← 이전 글</span>
                    <span className="blog-pn-title">{prevPost.title}</span>
                  </Link>
                ) : (
                  <span className="blog-pn blog-pn-blank" aria-hidden="true" />
                )}
                {nextPost ? (
                  <Link href={`/blog/${nextPost.slug}`} className="blog-pn blog-pn-next">
                    <span className="blog-pn-label">다음 글 →</span>
                    <span className="blog-pn-title">{nextPost.title}</span>
                  </Link>
                ) : (
                  <span className="blog-pn blog-pn-blank" aria-hidden="true" />
                )}
              </nav>
            )}
          </article>

          {/* PC 전용 따라다니는 목차 (1100px 미만에서는 CSS가 감춤) */}
          {showToc && <PostTocSide headings={post.headings} />}
        </div>
      </div>

      <SiteFooter />
    </div>
  );
}
