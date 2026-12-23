// ──────────────────────────────────────────────
// 물어보기 목록 — 검색 · 칩 · 카드 목록 · 더 보기 (브라우저에서 움직이는 부분)
//
// - 첫 20개는 서버가 그려서 넘겨준다(검색에 잡히게 HTML에 그대로 들어감).
// - 검색: 지금 불러온 질문 안에서 제목·답 한 줄·공정을 글자로 거른다(서버 안 부름).
// - 칩: "전체"면 서버가 준 첫 목록, 종류·공정 칩이면 API에서 그 조건 첫 쪽을 새로 받는다.
// - 더 보기: 마지막 질문 번호(커서) 다음 20개를 API로 받아 뒤에 붙인다.
// - 서버가 빈 목록을 넘겨주면 그대로 믿지 않고 브라우저에서 한 번 더 읽어 본다.
//   (2026-10-10 수리) 서버 그림은 60초 캐시라, 배포 직후나 DB 연결이 잠깐 끊겼을 때 그린
//   "빈 목록" 그림이 첫 손님에게 나갈 수 있다. 첫 손님이 폰이면 "폰에서만 질문이 없다"로 보였다.
// 작성일: 2026년 10월 03일
// 2026-12-22: 5번째 카드 뒤에 도토리 인테리어 컨설팅 배너(place=ask-list) 한 줄 — 형아 지시.
//   요즘 "견적서 봐 주세요" 글이 많아 견적 검토가 필요한 사람에게 컨설팅을 보이려고. 5건 미만이면 안 넣고,
//   "더 보기"로 늘어나도 5번째 뒤 한 개뿐. 목록 칸(.list, 간격 12px) 안 한 칸이라 카드와 좌우 끝·간격이 같다.
// 2026-12-22(2차): 스크롤 자동 더 보기 — 목록 끝이 화면 아래 600px 안에 오면 다음 20개를 받아 붙인다(블로그 목록과 같은 방식).
//   받는 동안엔 끝 자리에 "불러오는 중…" 한 줄(높이 고정). "더 보기" 단추는 관찰 기능이 없거나 받기가 실패했을 때만.
//   검색어를 치는 중엔 멈춘다(검색은 불러온 것 안에서만). 칩을 바꾸면 그 조건 첫 쪽부터 다시.
//   질문을 눌러 들어갔다가 뒤로 오면 불러온 목록·칩·스크롤 위치를 되살린다(lib/listAutoMore).
// ──────────────────────────────────────────────
'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { restoreScroll, saveListState, takeListState, useAutoMore } from '@/lib/listAutoMore';
import { ASK_CATEGORIES, LIST_TRADES, type AskCategory, type AskListItem } from '@/lib/ask/constants';
import AskCard from './AskCard';
import { IcSearch } from './icons';
import NationalHouseSlot from '@/components/ads/NationalHouseSlot';

/** 컨설팅 배너를 몇 번째 카드 뒤에 넣나 — 목록이 이보다 짧으면 안 넣는다 */
const HOUSE_AFTER = 5;

/**
 * 필터 두 줄 (형아 지시 2026년 10월 03일 — 네이버 카페식 말머리)
 *   첫째 줄: 전체 + 말머리(ASK_CATEGORIES — constants.ts 에 한 줄 더하면 칩도 자동으로 늘어남)
 *   둘째 줄: 공정(누르면 켜짐, 다시 누르면 꺼짐)
 * 둘 다 안 골랐으면 서버가 처음 그려 준 목록을 그대로 쓴다.
 */
type CatKey = AskCategory | null;

export default function AskListClient({
  initialItems,
  initialNext,
  total,
}: {
  initialItems: AskListItem[];
  initialNext: number | null;
  total: number;
}) {
  const [cat, setCat] = useState<CatKey>(null); // 고른 말머리(null=전체)
  const [trade, setTrade] = useState<string | null>(null); // 고른 공정(null=전체)
  // 기본 목록("전체"일 때 보여 줄 첫 쪽) — 처음엔 서버가 준 것, 다시 읽어 오면 그걸로 바뀐다
  const [base, setBase] = useState({ items: initialItems, next: initialNext });
  const [items, setItems] = useState(initialItems);
  const [next, setNext] = useState<number | null>(initialNext);
  const [loading, setLoading] = useState(false);
  // 서버가 빈 목록을 줬을 때 "진짜 0건인지" 다시 확인하는 중이면 true (그동안 "질문이 없어요" 대신 "불러오는 중…")
  const [checking, setChecking] = useState(initialItems.length === 0);
  // 다시 읽기마저 실패했으면 true — "질문이 없어요"(거짓말) 대신 "못 불러왔어요"를 보인다
  const [loadFailed, setLoadFailed] = useState(false);
  const [q, setQ] = useState('');
  // 지금 칩(말머리·공정)으로 거르는 중인지 — 다시 읽기 응답이 늦게 와도 거른 화면을 덮지 않게
  const filtering = useRef(false);
  // 자동 더 보기가 실패했으면 true — 그때만 "더 보기" 단추를 보여 다시 누를 수 있게
  const [moreFailed, setMoreFailed] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  // 지금 받는 중인지(같은 쪽을 두 번 받지 않게 — state 보다 먼저 바뀐다)
  const busy = useRef(false);

  /** API에서 한 쪽 받아오기 — 실패(서버 오류·연결 끊김)면 null */
  async function fetchPage(c: CatKey, t: string | null, cursor: number | null) {
    const sp = new URLSearchParams();
    if (cursor) sp.set('cursor', String(cursor));
    if (c) sp.set('category', c);
    if (t) sp.set('trade', t);
    try {
      const r = await fetch(`/api/ask/posts?${sp.toString()}`);
      if (!r.ok) return null;
      return (await r.json()) as { items: AskListItem[]; next: number | null };
    } catch {
      return null;
    }
  }

  // 서버가 빈 목록을 줬으면 브라우저에서 첫 쪽을 한 번 더 읽는다(빈 캐시 그림 대비).
  // 읽어 온 게 있으면 그걸로 바꾸고, 진짜 0건이거나 실패면 그대로 둔다.
  // 질문에서 뒤로 왔으면 불러온 목록·칩·스크롤 위치를 되살린다(서버 첫 목록 다시 읽기보다 먼저)
  const restored = useRef(false);
  useEffect(() => {
    const back = takeListState<{ items: AskListItem[]; next: number | null; cat: CatKey; trade: string | null; y: number }>('ask');
    if (!back || !Array.isArray(back.items) || back.items.length === 0) return;
    restored.current = true;
    setCat(back.cat);
    setTrade(back.trade);
    filtering.current = !!(back.cat || back.trade);
    setItems(back.items);
    setNext(back.next);
    setChecking(false);
    restoreScroll(back.y);
  }, []);

  useEffect(() => {
    if (initialItems.length > 0 || restored.current) return;
    let alive = true; // 화면을 떠난 뒤 도착한 응답은 버린다
    fetchPage(null, null, null).then((res) => {
      if (!alive) return;
      if (res && res.items.length > 0) {
        setBase({ items: res.items, next: res.next });
        // 그사이 사람이 칩을 눌렀으면(거르는 중) 지금 화면은 건드리지 않는다
        if (!filtering.current) {
          setItems(res.items);
          setNext(res.next);
        }
      }
      if (!res) setLoadFailed(true);
      setChecking(false);
    });
    return () => {
      alive = false;
    };
    // 처음 한 번만 — 서버가 준 첫 목록 기준
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 필터 바꾸기 — 둘 다 비면 처음 목록으로, 아니면 그 조건 첫 쪽을 새로 받기 */
  async function applyFilter(c: CatKey, t: string | null) {
    setCat(c);
    setTrade(t);
    filtering.current = !!(c || t);
    setMoreFailed(false);
    if (!c && !t) {
      setItems(base.items);
      setNext(base.next);
      return;
    }
    setLoading(true);
    try {
      const res = (await fetchPage(c, t, null)) ?? { items: [], next: null };
      setItems(res.items);
      setNext(res.next);
    } finally {
      setLoading(false);
    }
  }

  /** 더 보기 */
  async function loadMore() {
    if (!next || loading || busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      const res = await fetchPage(cat, trade, next);
      if (!res) {
        setMoreFailed(true); // 실패면 있던 목록 그대로 + "더 보기" 단추로 다시 누를 수 있게(자동은 멈춤)
        return;
      }
      setMoreFailed(false);
      setItems((prev) => [...prev, ...res.items.filter((x) => !prev.some((p) => p.id === x.id))]);
      setNext(res.next);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  // 자동 더 보기 — 다음 쪽이 있고, 검색 중이 아니고, 실패하지 않았을 때만. 목록이 늘 때마다 다시 관찰
  const auto = useAutoMore(endRef, !!next && !q && !moreFailed && !loading, loadMore, [items.length, cat, trade]);

  // 질문을 눌러 들어갈 때 지금 상태를 적어 둔다(뒤로 오면 되살림)
  const remember = (e: React.MouseEvent) => {
    if (!(e.target as HTMLElement).closest('a')) return;
    saveListState('ask', { items, next, cat, trade, y: window.scrollY });
  };

  // 검색어로 거르기 — 띄어쓰기 무시하고 제목·답 한 줄·공정에서 찾는다
  const shown = useMemo(() => {
    const needle = q.replace(/\s+/g, '').toLowerCase();
    if (!needle) return items;
    return items.filter((it) =>
      [it.title, it.summary ?? '', it.trades.join('')].join('').replace(/\s+/g, '').toLowerCase().includes(needle),
    );
  }, [items, q]);

  return (
    <>
      <label className="search">
        <IcSearch />
        <input data-clarity-mask="true" value={q} onChange={(e) => setQ(e.target.value)} placeholder="34평 실크 도배 얼마…" aria-label="질문 검색" />
      </label>
      {/* 첫째 줄: 전체 + 말머리 */}
      <div className="chips" role="tablist" aria-label="말머리">
        <button type="button" role="tab" aria-selected={cat === null} className={`chip${cat === null ? ' on' : ''}`} onClick={() => applyFilter(null, trade)}>
          전체
        </button>
        {ASK_CATEGORIES.map((c) => (
          <button key={c.key} type="button" role="tab" aria-selected={cat === c.key} className={`chip${cat === c.key ? ' on' : ''}`} onClick={() => applyFilter(c.key, trade)}>
            {c.label}
          </button>
        ))}
      </div>
      {/* 둘째 줄: 공정(작은 칩, 다시 누르면 꺼짐) */}
      <div className="chips chips-sub" aria-label="공정">
        {LIST_TRADES.map((t) => (
          <button key={t} type="button" aria-pressed={trade === t} className={`chip sm${trade === t ? ' sel' : ''}`} onClick={() => applyFilter(cat, trade === t ? null : t)}>
            {t}
          </button>
        ))}
      </div>

      {shown.length > 0 ? (
        <div className="list" onClickCapture={remember}>
          {shown.map((it, i) => (
            <Fragment key={it.id}>
              <AskCard item={it} />
              {/* 배너 안쪽 기본 위아래 여백(my-3)은 없애고 목록 간격(12px)만 쓴다 */}
              {i === HOUSE_AFTER - 1 && <NationalHouseSlot place="ask-list" wide className="my-0!" />}
            </Fragment>
          ))}
        </div>
      ) : (
        <div className="empty">
          {loading || (checking && !cat && !trade) ? (
            '불러오는 중…'
          ) : loadFailed && !cat && !trade && !q ? (
            <>
              <b>목록을 불러오지 못했어요</b>잠시 뒤 새로고침해 주세요
            </>
          ) : q ? (
            <>
              <b>찾는 질문이 아직 없어요</b>직접 물어보면 5~10분 뒤 답이 와요
            </>
          ) : (
            <>
              <b>아직 질문이 없어요</b>첫 질문을 올려 보세요
            </>
          )}
        </div>
      )}

      {/* 목록 끝 표시 — 자동으로 받는 동안 "불러오는 중…"(높이 고정이라 화면이 안 튐) */}
      {next && !q && auto && !moreFailed && (
        <div ref={endRef} className="more-auto" aria-live="polite">
          {loading ? '불러오는 중…' : ''}
        </div>
      )}
      {/* 예비 "더 보기" — 자동이 안 되는 브라우저이거나 받기가 실패했을 때만 */}
      {next && !q && (!auto || moreFailed) && (
        <button type="button" className="more" onClick={loadMore} disabled={loading}>
          {loading ? '불러오는 중…' : '더 보기'}{' '}
          {!cat && !trade && total > 0 && (
            <span className="n">
              {items.length} / {total.toLocaleString()}
            </span>
          )}
        </button>
      )}
    </>
  );
}
