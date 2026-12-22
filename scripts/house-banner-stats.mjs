#!/usr/bin/env node
// ──────────────────────────────────────────────
// 컨설팅 배너(전국 고정 슬롯 AD-N) 클릭 집계 보기 — 2026-12-22 (읽기 전용)
//
// [왜 만들었나]
//   배너 문구 7종을 무작위로 보여 주면서 클릭을 house_incon_<자리>-<문구번호> 로 나눠 센다.
//   관리자 화면은 house_incon* 전체 합만 보여 주므로, 문구별·자리별 합계를 여기서 본다.
//
// [사용법]  node scripts/house-banner-stats.mjs [일수=30]
//   .env.local 의 NEXT_PUBLIC_SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY 로 contact_clicks_daily 를 SELECT 만 한다.
//   쓰기 없음. 열쇠는 화면에 찍지 않는다.
//   종류 해석: house_incon(자리 모름) / house_incon_<자리>(문구 도입 전) / house_incon_<자리>-v<번호>
// ──────────────────────────────────────────────
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.loadEnvFile(path.join(ROOT, '.env.local'));
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('.env.local 에 NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 없습니다.');
  process.exit(1);
}

const days = Math.max(1, Math.min(3650, Number(process.argv[2]) || 30));
const since = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);

const sb = createClient(url, key, { auth: { persistSession: false } });
const { data, error } = await sb
  .from('contact_clicks_daily')
  .select('day, kind, page, runs')
  .like('kind', 'house_incon%')
  .gte('day', since)
  .limit(100000);
if (error) {
  console.error('조회 실패:', error.message);
  process.exit(1);
}

/** kind → { place, variant } */
function parse(kind) {
  const tail = kind === 'house_incon' ? '' : kind.slice('house_incon_'.length);
  const m = /^(.*)-(v\d{1,2})$/.exec(tail);
  return { place: (m ? m[1] : tail) || '(자리 모름)', variant: m ? m[2] : '(문구 없음)' };
}

const byVariant = new Map();
const byPlace = new Map();
const byBoth = new Map();
let total = 0;
for (const r of data ?? []) {
  const n = Number(r.runs) || 0;
  const { place, variant } = parse(r.kind);
  total += n;
  byVariant.set(variant, (byVariant.get(variant) ?? 0) + n);
  byPlace.set(place, (byPlace.get(place) ?? 0) + n);
  const both = `${variant} · ${place}`;
  byBoth.set(both, (byBoth.get(both) ?? 0) + n);
}

const show = (title, m) => {
  console.log(`\n[${title}]`);
  const rows = [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (!rows.length) console.log('  (없음)');
  for (const [k, v] of rows) console.log(`  ${k.padEnd(28)} ${String(v).padStart(6)}`);
};

console.log(`컨설팅 배너 클릭 — ${since} 부터 ${days}일, 합계 ${total}회 (봇 제외 서버 집계)`);
show('문구별', byVariant);
show('자리별', byPlace);
show('문구 × 자리', byBoth);
