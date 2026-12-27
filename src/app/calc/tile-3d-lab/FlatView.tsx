// ──────────────────────────────────────────────
// 욕실 타일 3D 시험판 — 정면 도면. 타일은 캔버스에, 숫자는 누를 수 있는 단추로 그린다.
//   끌면 타일이 밀린다. 먼저 움직인 방향(좌우 또는 위아래)으로만 밀리고 다른 방향은 잠긴다.
// 작성일: 2026년 12월 27일
// ──────────────────────────────────────────────
'use client';

import { useEffect, useRef, useState } from 'react';
import { EDGE_GAP, pieceLevel, type FaceLayout, type Level } from '@/lib/tile3d/layout';
import { ACCENT, DOOR, GROUT, LEVEL_COLOR, cutColor } from './colors';
import { Icon, fmt } from './parts';

export type Axis = 'h' | 'v';
export type EndKey = 'left' | 'right' | 'bottom' | 'top';

interface Props {
  face: FaceLayout;
  joint: number;
  axis: Axis;
  /** 두께를 빼기 전 잰 폭 */
  measured: number;
  /** 끄는 중(처음부터 움직인 mm, 달라붙는 거리 mm) */
  onDrag: (axis: Axis, mm: number, near: number) => void;
  onDrop: () => void;
  onEnd: (end: EndKey) => void;
}

/** 도면 둘레 여백(px) — 끝 조각 숫자가 들어갈 자리 */
const PAD = { l: 58, r: 20, t: 52, b: 34 };
const levelText = (l: Level) => (l >= 2 ? 'text-danger' : l === 1 ? 'text-[#9A7400]' : 'text-ink');

export default function FlatView({ face, joint, axis, measured, onDrag, onDrop, onEnd }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; axis: Axis | null } | null>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 면이 칸 안에 가득 차게 — 1mm 가 몇 px 인지
  const k = box.w ? Math.max(0.01, Math.min((box.w - PAD.l - PAD.r) / face.w, (box.h - PAD.t - PAD.b) / face.h)) : 0;
  const x0 = PAD.l + (box.w - PAD.l - PAD.r - face.w * k) / 2;
  const y0 = PAD.t + (box.h - PAD.t - PAD.b - face.h * k) / 2;

  useEffect(() => {
    const c = canvasRef.current;
    const g = c?.getContext('2d');
    if (!c || !g || !k) return;
    const dpr = Math.min(window.devicePixelRatio, 2);
    const [pw, ph] = [Math.round(box.w * dpr), Math.round(box.h * dpr)];
    if (c.width !== pw || c.height !== ph) {
      c.width = pw;
      c.height = ph;
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, box.w, box.h);
    // 바탕 = 줄눈 색
    g.fillStyle = GROUT;
    g.fillRect(x0, y0, face.w * k, face.h * k);
    // 줄눈은 실제 폭. 1화소보다 가늘 때만 타일을 조금 줄여 선이 보이게 한다
    const lack = Math.max(0, 1 / dpr - joint * k) + 0.0001;
    const cutC = cutColor(face.tile.color);
    const red: [number, number, number, number][] = [];
    for (const cell of face.cells) {
      g.fillStyle = cell.full ? face.tile.color : cell.level ? LEVEL_COLOR[cell.level] : cutC;
      for (const p of cell.parts) {
        const r: [number, number, number, number] = [
          x0 + p.x * k + lack / 2,
          y0 + (face.h - p.y - p.h) * k + lack / 2,
          Math.max(p.w * k - lack, 0.5),
          Math.max(p.h * k - lack, 0.5),
        ];
        g.fillRect(...r);
        if (cell.level >= 2) red.push(r);
      }
    }
    // 빨강 조각 빗금 — 빨간 칸만 오려 내고 한 번에 긋는다
    if (red.length) {
      g.save();
      g.beginPath();
      for (const r of red) g.rect(...r);
      g.clip();
      g.beginPath();
      for (let x = x0 - face.h * k; x < x0 + face.w * k; x += 9) {
        g.moveTo(x, y0 + face.h * k);
        g.lineTo(x + face.h * k, y0);
      }
      g.strokeStyle = 'rgba(255,255,255,.72)';
      g.lineWidth = 3;
      g.stroke();
      g.restore();
    }
    // 문 — 둘레에 남는 조각 치수는 문 안쪽 빈자리에 적는다
    if (face.hole) {
      const h = face.hole;
      const [hx, hy, hw, hh] = [x0 + h.x * k, y0 + (face.h - h.h) * k, h.w * k, h.h * k];
      g.fillStyle = DOOR;
      g.fillRect(hx, hy, hw, hh);
      g.font = "700 15px Pretendard, sans-serif";
      g.textBaseline = 'middle';
      const put = (v: number | null, tile: number, x: number, y: number, align: CanvasTextAlign) => {
        if (v === null) return;
        const l = pieceLevel(v, tile, joint);
        g.fillStyle = l >= 2 ? '#C0392B' : l === 1 ? '#8A6800' : '#2A2018';
        g.textAlign = align;
        g.fillText(`${fmt(v)}${l === 3 ? ' !' : ''}`, x, y);
      };
      put(h.left, face.tile.w, hx + 6, hy + hh * 0.6, 'left');
      put(h.right, face.tile.w, hx + hw - 6, hy + hh * 0.6, 'right');
      put(h.top, face.tile.h, hx + hw / 2, hy + 14, 'center');
    }
    // 가운데 기준선
    g.strokeStyle = ACCENT;
    g.lineWidth = 1.5;
    g.setLineDash([6, 5]);
    g.beginPath();
    if (axis === 'h') {
      g.moveTo(x0 + (face.w * k) / 2, y0 - 6);
      g.lineTo(x0 + (face.w * k) / 2, y0 + face.h * k + 6);
    } else {
      g.moveTo(x0 - 6, y0 + (face.h * k) / 2);
      g.lineTo(x0 + face.w * k + 6, y0 + (face.h * k) / 2);
    }
    g.stroke();
    g.setLineDash([]);
  }, [face, joint, axis, box, k, x0, y0]);

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.axis) {
      if (Math.hypot(dx, dy) < 7) return;
      d.axis = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
      setDragging(true);
    }
    onDrag(d.axis, (d.axis === 'h' ? dx : -dy) / k, 5 / k);
  };
  const up = (e: React.PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    if (drag.current.axis) onDrop();
    drag.current = null;
    setDragging(false);
  };

  const { ends, tile } = face;
  const endBtn = (key: EndKey, size: number, t: number, style: React.CSSProperties, cls: string) => {
    const l = pieceLevel(size, t, joint);
    return (
      <button
        type="button"
        onClick={() => onEnd(key)}
        aria-label={`${{ left: '왼쪽', right: '오른쪽', bottom: '아래', top: '위' }[key]} 끝 조각 ${fmt(size)}mm`}
        data-end={key}
        data-level={l}
        className={`absolute h-12 min-w-14 flex items-center font-extrabold tabular-nums touch-manipulation ${cls} ${levelText(l)}`}
        style={style}
      >
        <span className="border-b-2 border-dotted border-current leading-tight">{fmt(size)}</span>
        {l === 3 && <span className="ml-0.5">!</span>}
      </button>
    );
  };

  return (
    <div ref={boxRef} className="relative w-full h-full overflow-hidden select-none" data-flat={face.id}>
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full touch-none cursor-move"
        aria-label="타일 나누기 도면"
        onPointerDown={(e) => {
          if (drag.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: null };
        }}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />
      {k > 0 && (
        <>
          {endBtn('left', ends.left, tile.w, { left: x0, top: y0 - 48 }, 'text-[22px] justify-start')}
          {endBtn('right', ends.right, tile.w, { right: box.w - x0 - face.w * k, top: y0 - 48 }, 'text-[22px] justify-end')}
          {endBtn('top', ends.top, tile.h, { right: box.w - x0 + 6, top: y0 - 12 }, 'text-[15px] justify-end')}
          {endBtn('bottom', ends.bottom, tile.h, { right: box.w - x0 + 6, top: y0 + face.h * k - 36 }, 'text-[15px] justify-end')}
          {!dragging && (
            <span
              className="absolute pointer-events-none w-[72px] h-10 rounded-full bg-accent/85 text-white flex items-center justify-center"
              style={{ left: x0 + (face.w * k) / 2 - 36, top: y0 + (face.h * k) / 2 - 20 }}
            >
              <Icon name={axis === 'h' ? 'horizontal' : 'vertical'} />
            </span>
          )}
          {/* 완성 폭(크게) · 잰 폭(작게) */}
          <span className="absolute left-0 right-0 text-center tabular-nums pointer-events-none" style={{ top: y0 + face.h * k + 6, marginLeft: x0 - (box.w - x0 - face.w * k) }}>
            <b className="t-body !font-bold text-ink">{fmt(face.w)}</b>
            {measured !== face.w && <span className="t-sub text-ink-2 ml-1.5">{fmt(measured)}</span>}
          </span>
        </>
      )}
      {/* 벽 끝 틈은 계산에 들어 있음을 화면 읽기 도구에만 알린다 */}
      <span className="sr-only">벽 끝 틈 {EDGE_GAP}mm 포함</span>
    </div>
  );
}
