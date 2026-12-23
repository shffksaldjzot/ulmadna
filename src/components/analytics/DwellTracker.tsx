'use client';
// ──────────────────────────────────────────────
// 구역별 머문 시간 재기(2026-12-23) — "어느 위치에서 오래 머물렀는지"
//
// [재는 법] 1초에 한 번, 탭이 보이는 동안만, 화면 위에서 40% 높이(읽는 줄)에 걸린 요소 하나를 집어
//   그 요소가 속한 구역에 1초를 더한다. 스크롤 이벤트는 쓰지 않는다(화면 성능에 영향 없게).
//   - 글(mode "h2"): 소제목(h2)부터 다음 소제목 전까지가 한 구역. 첫 소제목 앞은 "도입", 본문 뒤는 "글 끝".
//   - 그 밖(mode "attr"): data-dwell="열쇠"(data-dwell-title="이름") 가 붙은 가장 가까운 조상이 구역.
//   구역 안에서 무엇을 보고 있었는지(표·그림·계산기 길잡이·배너 등)도 같이 센다(sec_kind·sec_mix).
//
// [보내는 때] 화면이 가려질 때(visibilitychange hidden)·페이지를 떠날 때(pagehide)·다른 주소로 옮길 때.
//   5초 이상 머문 구역만, 한 페이지뷰에 최대 8개. 다시 돌아와 더 읽으면 남은 몫 안에서 늘어난 초만 더 보낸다.
//   전송은 GA4 기본 방식(beacon — 페이지가 닫혀도 나간다. 따로 transport_type 을 주면 이벤트 값으로 섞여 들어가 뺐다). 봇·미리보기에서는 보내지 않는다(lib/behavior.ts).
//
// 이벤트: section_dwell { page_type, slug, place(구역 열쇠), sec_idx, sec_title, sec_kind, sec_mix, dwell_sec, dwell_band }
// ──────────────────────────────────────────────
import { useEffect } from 'react';
import { track } from '@/lib/analytics';
import { behaviorAllowed, clip, secBand } from '@/lib/behavior';

const MAX_EVENTS = 8; // 한 페이지뷰 최대 전송 수
const MIN_SEC = 5; // 이보다 짧게 머문 구역은 보내지 않는다

interface Props {
  /** blog · home · sise · ask */
  pageType: string;
  /** 글 주소 등(사람을 알아볼 수 없는 값만) */
  slug: string;
  /** 재는 범위(CSS 선택자) */
  root: string;
  mode: 'h2' | 'attr';
  /** h2 모드: 본문 범위(이 밖은 "글 머리"/"글 끝") */
  body?: string;
}

interface Sec {
  idx: number;
  title: string;
  sec: number;
  sentSec: number;
  kinds: Record<string, number>;
}

/** 읽는 줄에 걸린 요소가 무엇인지 — 구역 안의 특별한 덩어리를 구분한다 */
function kindOf(el: Element): string {
  if (el.closest('[data-guide]')) return 'calc_guide';
  if (el.closest('[data-ad-slot], ins.adsbygoogle, .blog-ad')) return 'banner';
  if (el.closest('.sise-box')) return 'sise_box';
  if (el.closest('.nx')) return 'next_step';
  if (el.closest('.blog-inline-related')) return 'related';
  if (el.closest('table, .blog-table-wrap')) return 'table';
  if (el.closest('img, picture, figure, video, svg, canvas')) return 'image';
  if (el.closest('.blog-spoiler')) return 'spoiler';
  if (el.closest('ul, ol')) return 'list';
  if (el.closest('blockquote')) return 'quote';
  return 'text';
}

/** 문서 순서로 el 앞에 오는 마지막 소제목 번호(없으면 -1) — 이분 탐색 */
function lastHeadingBefore(hs: Element[], el: Element): number {
  let lo = 0;
  let hi = hs.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const h = hs[mid];
    const before = h === el || h.contains(el) || !!(h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (before) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

export default function DwellTracker({ pageType, slug, root, mode, body }: Props) {
  useEffect(() => {
    if (!behaviorAllowed()) return;
    const secs = new Map<string, Sec>();
    let budget = MAX_EVENTS;
    let heads: Element[] = [];
    let tick = 0;

    const add = (key: string, idx: number, title: string, kind: string) => {
      let s = secs.get(key);
      if (!s) {
        s = { idx, title, sec: 0, sentSec: 0, kinds: {} };
        secs.set(key, s);
      }
      s.sec += 1;
      s.kinds[kind] = (s.kinds[kind] ?? 0) + 1;
    };

    const sample = () => {
      if (document.visibilityState !== 'visible') return;
      const r = document.querySelector(root);
      if (!r) return;
      const rect = r.getBoundingClientRect();
      const vh = window.innerHeight;
      const y = vh * 0.4;
      if (rect.top > y || rect.bottom < y) return; // 읽는 줄이 범위 밖
      const x = (Math.max(rect.left, 0) + Math.min(rect.right, window.innerWidth)) / 2;
      const el = document.elementFromPoint(x, y);
      if (!el || !r.contains(el)) return;
      const kind = kindOf(el);

      if (mode === 'attr') {
        const z = el.closest('[data-dwell]') as HTMLElement | null;
        if (!z || !r.contains(z)) return;
        const key = z.dataset.dwell || 'none';
        const all = Array.from(r.querySelectorAll('[data-dwell]'));
        add(key, all.indexOf(z), z.dataset.dwellTitle || key, kind);
        return;
      }

      // 글: 소제목 목록은 10초마다 새로 읽는다(늦게 그려지는 덩어리 대비)
      if (tick++ % 10 === 0) heads = Array.from(r.querySelectorAll(`${body ?? ''} h2`));
      const b = body ? r.querySelector(body) : null;
      if (b && !b.contains(el)) {
        const after = !!(b.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
        if (after) add('end', 99, '글 끝', kind);
        else add('head', -1, '글 머리', kind);
        return;
      }
      const i = lastHeadingBefore(heads, el);
      if (i < 0) add('s00', 0, '도입', kind);
      else add(`s${String(i + 1).padStart(2, '0')}`, i + 1, heads[i].textContent || '', kind);
    };

    const flush = () => {
      if (budget <= 0) return;
      const ready = [...secs.entries()]
        .map(([key, s]) => ({ key, s, d: s.sec - s.sentSec }))
        .filter((x) => x.d >= MIN_SEC)
        .sort((a, b) => b.d - a.d)
        .slice(0, budget);
      for (const { key, s, d } of ready) {
        const total = Object.values(s.kinds).reduce((a, v) => a + v, 0) || 1;
        const ranked = Object.entries(s.kinds).sort((a, b) => b[1] - a[1]);
        // 가장 오래 본 덩어리. 다만 글자(text)보다 특별한 덩어리가 3초 이상이면 그쪽을 적는다
        const special = ranked.find(([k, v]) => k !== 'text' && v >= 3);
        track('section_dwell', {
          page_type: pageType,
          slug,
          place: key,
          sec_idx: s.idx,
          sec_title: clip(s.title, 30),
          sec_kind: special ? special[0] : ranked[0][0],
          sec_mix: ranked.slice(0, 3).map(([k, v]) => `${k}:${Math.round((100 * v) / total)}`).join(','),
          dwell_sec: d,
          dwell_band: secBand(d),
        });
        s.sentSec = s.sec;
        budget -= 1;
      }
    };

    const timer = window.setInterval(sample, 1000);
    const onVis = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', flush);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', flush);
      flush(); // 다른 주소로 옮길 때(화면 안 이동)
    };
  }, [pageType, slug, root, mode, body]);

  return null;
}
