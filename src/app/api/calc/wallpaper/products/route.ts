// ──────────────────────────────────────────────
// 도배 제품마다의 총액 — POST /api/calc/wallpaper/products
//
// 제품 시트가 "우리 집 기준 차액"을 보여 주려고 부른다. 요청 모양은 /api/calc/wallpaper 와 같다.
// 합계 금액만 돌려주고, 사람이 돌린 계산이 아니므로 계산 횟수(recordCalcRun)에는 안 센다.
//
// 작성일: 2026년 12월 27일
// ──────────────────────────────────────────────

import { NextResponse } from 'next/server';
import { wallpaperProductCosts } from '@/server/calc/options';
import { parseInput, ValidationError } from '@/server/calc/validate/wallpaper';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const input = parseInput(await request.json());
    return NextResponse.json({ items: wallpaperProductCosts(input) });
  } catch (e) {
    if (e instanceof ValidationError || e instanceof SyntaxError) {
      return NextResponse.json({ error: '입력을 확인해 주세요' }, { status: 400 });
    }
    console.error('[calc/wallpaper/products] 계산 실패', e);
    return NextResponse.json({ error: '계산 중 문제가 생겼습니다' }, { status: 500 });
  }
}
