// 욕실 타일 3D 시험판 — 3D 칸. three.js 는 이 칸이 뜰 때 따로 내려받는다 (2026년 12월 27일)
'use client';

import { memo, useEffect, useRef } from 'react';
import type { FaceId } from '@/lib/tile3d/layout';
import type { RoomData, RoomScene } from './three/roomScene';
import { Icon } from './parts';

interface Props {
  data: RoomData;
  onPick: (id: FaceId) => void;
  /** 3D를 못 쓰는 기기이거나 내려받기에 실패했을 때 */
  onFail: () => void;
}

/** memo — 정면 도면을 끄는 동안에는 자료가 그대로라 다시 그리지 않는다 */
export default memo(function RoomView({ data, onPick, onFail }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<RoomScene | null>(null);
  // 늦게 만들어지는 그림판이 늘 최신 값을 쓰도록 담아 둔다
  const latest = useRef({ data, onPick, onFail });
  useEffect(() => {
    latest.current = { data, onPick, onFail };
    sceneRef.current?.setData(data);
  }, [data, onPick, onFail]);

  useEffect(() => {
    let gone = false;
    import('./three/roomScene')
      .then(({ RoomScene }) => {
        if (gone || !canvasRef.current) return;
        const s = new RoomScene(canvasRef.current, (id) => latest.current.onPick(id));
        sceneRef.current = s;
        s.setData(latest.current.data);
      })
      .catch(() => {
        if (!gone) latest.current.onFail();
      });
    return () => {
      gone = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  return (
    <div className="relative w-full h-full">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full touch-none cursor-grab active:cursor-grabbing" aria-label="욕실 3D" data-room3d />
      <button
        type="button"
        onClick={() => sceneRef.current?.home()}
        aria-label="처음 시점"
        className="absolute right-3 top-3 h-14 w-14 rounded-2xl bg-surface border border-line flex items-center justify-center text-ink active:bg-v1-card-soft"
      >
        <Icon name="home" />
      </button>
    </div>
  );
});
