// ──────────────────────────────────────────────
// 물어보기 질문 글 — 첨부 사진 칸 + 같은 화면 사진 뷰어(확대·넘기기) — 2026-12-22
//
// [왜 만들었나]
//   형아 지시(2026-12-22): 사진을 누르면 새 창으로 원본이 열려 페이지를 떠났다.
//   견적서 사진은 글씨가 작아 확대가 꼭 필요하니, 같은 화면 위에 어두운 뷰어를 띄우고 확대·이동·넘기기를 넣는다.
//
// [동작]
//   - 열기: 사진 칸을 누르면 그 사진부터 뷰어가 뜬다. 뒤 화면은 스크롤되지 않는다.
//   - 닫기: 확대하지 않은 상태에서 한 번 누르기(사진·배경 어디든) / Esc / 오른쪽 위 X / 뒤로 가기(페이지는 그대로).
//     끌었거나 두 손가락으로 벌렸거나 확대 중일 때의 누름은 닫기로 치지 않는다.
//   - 확대: 휴대폰 = 두 손가락 벌리기, 두 번 톡톡(확대 ↔ 원래대로). PC = 돋보기 +/− 단추, 마우스 휠.
//     확대한 상태에서 끌면 이동. 손가락 한 번 치기는 두 번 치기인지 잠깐(260ms) 기다린 뒤 닫는다.
//   - 넘기기: 여러 장이면 좌우 꺾쇠(PC), 옆으로 밀기(휴대폰), ←/→ 키. 위에 "2 / 5" 순서.
//   - 글자 설명 없이 아이콘만(icons.tsx 선 아이콘). 라이브러리 없이 포인터 이벤트로 직접 만든다.
//   - 원본 주소로 새 창 여는 링크는 없앴다. 길게 눌러 저장 같은 브라우저 기본 동작은 막지 않는다.
// ──────────────────────────────────────────────
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IcBack, IcClose, IcNext, IcZoomIn, IcZoomOut } from './icons';

export interface AskPhoto {
  /** 가린 사본 주소 — 아직 가리기 전이면 null(자리만 보임) */
  src: string | null;
  alt: string;
}

const MAX = 5; // 가장 크게
const STEP = 1.6; // 단추 한 번 확대 배율
const DOUBLE = 2.5; // 두 번 치기 확대 배율
const TAP_MOVE = 8; // 이만큼(px) 넘게 움직이면 누름이 아니라 끌기
const TAP_WAIT = 260; // 두 번 치기 기다리는 시간(ms)

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export default function AskPhotos({ photos }: { photos: AskPhoto[] }) {
  // 뷰어에 보일 수 있는 사진(가린 사본이 있는 것)만 — 순서 표시도 이 기준
  const ready = photos.map((p, i) => ({ ...p, i })).filter((p): p is { src: string; alt: string; i: number } => !!p.src);
  const [open, setOpen] = useState<number | null>(null); // ready 안 순번
  const pushed = useRef(false); // 뒤로 가기 닫기용 기록을 하나 넣었는지

  const show = (i: number) => {
    const k = ready.findIndex((p) => p.i === i);
    if (k < 0) return;
    if (!pushed.current) {
      history.pushState({ ...(history.state ?? {}), askViewer: true }, '');
      pushed.current = true;
    }
    setOpen(k);
  };

  // 닫기(단추·Esc·누르기) — 넣어 둔 기록이 있으면 뒤로 가서 지우고, popstate 에서 실제로 닫는다
  const close = () => {
    if (pushed.current) history.back();
    else setOpen(null);
  };

  useEffect(() => {
    const onPop = () => {
      if (!pushed.current) return;
      pushed.current = false;
      setOpen(null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  return (
    <>
      <div className="photos" aria-label="올린 견적서 사진">
        {photos.map((p, i) =>
          p.src ? (
            <button key={i} type="button" className="ph" onClick={() => show(i)} aria-label={`${p.alt} 크게 보기`} aria-haspopup="dialog">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img data-clarity-mask="true" src={p.src} alt={p.alt} loading="lazy" />
            </button>
          ) : (
            <div key={i}>
              견적서 {i + 1}장
              <br />
              <small>가리는 중</small>
            </div>
          ),
        )}
      </div>
      {open !== null && ready.length > 0 && <Viewer photos={ready} index={open} onIndex={setOpen} onClose={close} />}
    </>
  );
}

function Viewer({
  photos,
  index,
  onIndex,
  onClose,
}: {
  photos: { src: string; alt: string }[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const [s, setS] = useState(1); // 배율
  const [t, setT] = useState({ x: 0, y: 0 }); // 이동(px)
  const [anim, setAnim] = useState(false); // 단추·두 번 치기·제자리 돌아가기는 부드럽게, 손가락 따라갈 때는 바로
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const st = useRef({ s: 1, x: 0, y: 0 }); // 이벤트 안에서 쓰는 최신 값(화면 값과 늘 같이 바꾼다)
  /** 배율·이동을 한 번에 바꾼다 — 연달아 오는 이벤트(휠·손가락)가 그리기 전에도 최신 값을 읽게 ref 도 같이 */
  const view = useCallback((sc: number, x: number, y: number, smooth: boolean) => {
    st.current = { s: sc, x, y };
    setAnim(smooth);
    setS(sc);
    setT({ x, y });
  }, []);
  const many = photos.length > 1;

  /** 이동 범위 제한 — 확대된 사진 가장자리가 화면 안쪽으로 들어오지 않게 */
  const bound = useCallback((x: number, y: number, sc: number) => {
    const el = img.current;
    const w = el?.offsetWidth ?? 0;
    const h = el?.offsetHeight ?? 0;
    const vw = stage.current?.clientWidth ?? w;
    const vh = stage.current?.clientHeight ?? h;
    const mx = Math.max(0, (w * sc - vw) / 2);
    const my = Math.max(0, (h * sc - vh) / 2);
    return { x: clamp(x, -mx, mx), y: clamp(y, -my, my) };
  }, []);

  /** 화면 가운데 기준 점(px, py)을 고정한 채 배율을 바꾼다 */
  const zoomAt = useCallback(
    (next: number, px = 0, py = 0, smooth = true) => {
      const { s: s0, x, y } = st.current;
      const s1 = clamp(next, 1, MAX);
      if (s1 === 1) return view(1, 0, 0, smooth);
      const b = bound(px - (px - x) * (s1 / s0), py - (py - y) * (s1 / s0), s1);
      view(s1, b.x, b.y, smooth);
    },
    [bound, view],
  );

  const go = useCallback(
    (d: number) => {
      if (!many) return;
      view(1, 0, 0, false); // 사진이 바뀌면 원래 크기로
      onIndex((index + d + photos.length) % photos.length);
    },
    [many, index, photos.length, onIndex, view],
  );


  // 뒤 화면 스크롤 막기 + 닫힐 때 누른 사진 단추로 포커스 돌려주기
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const html = document.documentElement;
    const keep = { b: document.body.style.overflow, h: html.style.overflow };
    document.body.style.overflow = 'hidden';
    html.style.overflow = 'hidden';
    closeBtn.current?.focus();
    return () => {
      document.body.style.overflow = keep.b;
      html.style.overflow = keep.h;
      prev?.focus?.();
    };
  }, []);

  // 키보드: Esc 닫기, ←/→ 넘기기, +/− 확대, Tab 은 뷰어 안에서만 돈다
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === '+' || e.key === '=') zoomAt(st.current.s * STEP);
      else if (e.key === '-') zoomAt(st.current.s / STEP);
      else if (e.key === 'Tab' && root.current) {
        const f = [...root.current.querySelectorAll<HTMLElement>('button:not([disabled])')];
        if (!f.length) return;
        const i = f.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey && (i <= 0)) {
          e.preventDefault();
          f[f.length - 1].focus();
        } else if (!e.shiftKey && (i === f.length - 1 || i < 0)) {
          e.preventDefault();
          f[0].focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [go, onClose, zoomAt]);

  // 마우스 휠 확대·축소(커서 자리 기준) — 페이지가 같이 굴러가지 않게 passive:false
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left - r.width / 2;
      const py = e.clientY - r.top - r.height / 2;
      zoomAt(st.current.s * Math.exp(-e.deltaY * 0.0015), px, py, false);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  // ── 손가락·마우스 ──
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const g = useRef({
    moved: false, // 이번 누름에서 끌었나
    pinched: false, // 이번 누름에서 두 손가락이었나
    sx: 0,
    sy: 0, // 누른 자리
    tx: 0,
    ty: 0, // 누를 때 이동값
    d0: 0,
    s0: 1,
    mx: 0,
    my: 0, // 두 손가락 시작 거리·배율·가운데
    swipe: 0, // 원래 크기에서 옆으로 민 거리
    lastTap: 0,
    lx: 0,
    ly: 0,
    timer: 0 as number | ReturnType<typeof setTimeout>,
  });
  const [swipe, setSwipe] = useState(0);

  const center = (x: number, y: number) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: x - r.left - r.width / 2, y: y - r.top - r.height / 2 };
  };

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return; // 단추는 단추대로
    if (e.pointerType === 'mouse' && e.button !== 0) return; // 오른쪽 단추(저장 메뉴)는 건드리지 않는다
    stage.current?.setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const G = g.current;
    if (pts.current.size === 1) {
      G.moved = false;
      G.pinched = false;
      G.sx = e.clientX;
      G.sy = e.clientY;
      G.tx = st.current.x;
      G.ty = st.current.y;
      G.swipe = 0;
    } else if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      G.pinched = true;
      G.d0 = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      G.s0 = st.current.s;
      const c = center((a.x + b.x) / 2, (a.y + b.y) / 2);
      G.mx = c.x;
      G.my = c.y;
      G.tx = st.current.x;
      G.ty = st.current.y;
      setSwipe(0);
    }
  };

  const onMove = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const G = g.current;
    if (pts.current.size >= 2) {
      const [a, b] = [...pts.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const s1 = clamp((G.s0 * d) / G.d0, 1, MAX);
      const c = center((a.x + b.x) / 2, (a.y + b.y) / 2);
      // 시작 가운데 점이 손가락 가운데를 따라가게
      const nx = c.x - (G.mx - G.tx) * (s1 / G.s0);
      const ny = c.y - (G.my - G.ty) * (s1 / G.s0);
      const nb = s1 === 1 ? { x: 0, y: 0 } : bound(nx, ny, s1);
      view(s1, nb.x, nb.y, false);
      return;
    }
    const dx = e.clientX - G.sx;
    const dy = e.clientY - G.sy;
    if (!G.moved && Math.hypot(dx, dy) > TAP_MOVE) G.moved = true;
    if (!G.moved || G.pinched) return;
    if (st.current.s > 1) {
      const b = bound(G.tx + dx, G.ty + dy, st.current.s);
      view(st.current.s, b.x, b.y, false);
    } else if (many) {
      setAnim(false);
      G.swipe = dx;
      setSwipe(dx);
    }
  };

  const onUp = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.delete(e.pointerId);
    const G = g.current;
    if (pts.current.size > 0) return; // 아직 손가락이 남아 있음
    if (G.pinched) {
      if (st.current.s < 1.05) zoomAt(1);
      return;
    }
    if (G.moved) {
      // 원래 크기에서 옆으로 충분히 밀었으면 넘기기
      if (st.current.s === 1 && many && Math.abs(G.swipe) > 60) go(G.swipe < 0 ? 1 : -1);
      setAnim(true);
      setSwipe(0);
      return;
    }
    // 여기부터는 "누르기"
    if (e.pointerType === 'mouse') {
      // PC 마우스: 확대 안 했을 때만 바로 닫는다(확대·축소는 단추와 휠)
      if (st.current.s === 1) onClose();
      return;
    }
    const now = Date.now();
    const near = Math.hypot(e.clientX - G.lx, e.clientY - G.ly) < 30;
    if (now - G.lastTap < TAP_WAIT && near) {
      // 두 번 치기: 확대 ↔ 원래대로
      clearTimeout(G.timer);
      G.lastTap = 0;
      if (st.current.s > 1) zoomAt(1);
      else {
        const c = center(e.clientX, e.clientY);
        zoomAt(DOUBLE, c.x, c.y);
      }
      return;
    }
    G.lastTap = now;
    G.lx = e.clientX;
    G.ly = e.clientY;
    const wasZoomed = st.current.s > 1;
    clearTimeout(G.timer);
    G.timer = setTimeout(() => {
      if (!wasZoomed && st.current.s === 1) onClose();
    }, TAP_WAIT);
  };

  const onCancel = (e: React.PointerEvent) => {
    pts.current.delete(e.pointerId);
    setSwipe(0);
  };

  useEffect(() => () => clearTimeout(g.current.timer), []);

  const p = photos[index];
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return createPortal(
    <div ref={root} className="ask-viewer" role="dialog" aria-modal="true" aria-label={p.alt}>
      <div
        ref={stage}
        className="stage"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img data-clarity-mask="true"
          ref={img}
          key={p.src}
          src={p.src}
          alt={p.alt}
          draggable={false}
          style={{
            transform: `translate3d(${t.x + swipe}px, ${t.y}px, 0) scale(${s})`,
            transition: anim ? 'transform .2s ease-out' : 'none',
            cursor: s > 1 ? 'grab' : 'zoom-out',
          }}
        />
      </div>

      {many && (
        <div className="count" aria-live="polite">
          {index + 1} / {photos.length}
        </div>
      )}
      <button ref={closeBtn} type="button" className="vb close" onClick={onClose} onPointerDown={stop} aria-label="닫기">
        <IcClose />
      </button>
      <div className="zoom">
        <button type="button" className="vb" onClick={() => zoomAt(s / STEP)} disabled={s <= 1} aria-label="축소">
          <IcZoomOut />
        </button>
        <button type="button" className="vb" onClick={() => zoomAt(s * STEP)} disabled={s >= MAX} aria-label="확대">
          <IcZoomIn />
        </button>
      </div>
      {many && (
        <>
          <button type="button" className="vb nav prev" onClick={() => go(-1)} aria-label="이전 사진">
            <IcBack />
          </button>
          <button type="button" className="vb nav next" onClick={() => go(1)} aria-label="다음 사진">
            <IcNext />
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}
