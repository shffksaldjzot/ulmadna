// 물어보기 글이 사라지거나 돌아왔을 때 다시 그릴 화면 — 2026년 12월 26일
import 'server-only';
import { revalidatePath } from 'next/cache';

/** 목록·글 화면·사이트맵을 바로 새로 그린다 */
export function revalidateAsk() {
  revalidatePath('/ask');
  revalidatePath('/ask/[slug]', 'page');
  revalidatePath('/sitemap.xml');
}
