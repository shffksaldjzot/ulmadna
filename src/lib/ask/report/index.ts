/**
 * 내 견적서 비교 — 답변 근거(basis)에서 리포트 입력 꺼내기 + 리포트 만들기
 *
 * 입력 순서: basis.report(작업자가 판독 결과에서 줄여 넣은 것, 작업자 스위치 ASK_REPORT_INPUT=1 일 때만 생김)
 *          → 없으면 basis.rows(예전 답의 줄별 결과. 12줄이 넘으면 공정 합계로 묶여 있어 "따로 안 적힌 항목"은 못 본다)
 * 개발 서버에서만 ASK_REPORT_FIXTURE=1 이면 시험 자료(이미 판독된 물어보기 견적)를 글 번호로 찾아 쓴다(캡처용).
 *
 * 작성: 2026년 12월 22일
 */
import fs from 'node:fs';
import path from 'node:path';
import rates from '@/data/sise/report-rates.json';
import { isPublished, sise } from '@/lib/sise/data';
import { buildReport, hasContent, type Report, type ReportRates } from './build';
import type { ReportInput, ReportLine } from './rules';

/** 끄는 스위치(운영에서 문제가 생기면 ASK_REPORT_OFF=1) */
export const reportEnabled = () => process.env.ASK_REPORT_OFF !== '1';

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function cleanLines(v: unknown): ReportLine[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((l): l is Record<string, unknown> => !!l && typeof l === 'object')
    .map(l => ({ p: String(l.p ?? l.process ?? 'other'), n: String(l.n ?? l.name ?? ''), a: isNum(l.a) ? l.a : isNum(l.amount) ? l.amount : null }))
    .slice(0, 200);
}

interface PostLike {
  id: number;
  pyeong: number | null;
  trades: string[];
}

/** basis(jsonb) → 리포트 입력. 쓸 것이 없으면 null */
export function inputFromBasis(basis: Record<string, unknown>, post: PostLike): ReportInput | null {
  const scopeChoice = post.trades.includes('전체 올수리') ? 'full' : null;
  const r = basis.report as Record<string, unknown> | undefined;
  if (r && typeof r === 'object' && Array.isArray(r.lines)) {
    return {
      pyeong: isNum(r.pyeong) ? r.pyeong : post.pyeong,
      scope: r.scope === 'full' || r.scope === 'partial' ? r.scope : null,
      scopeChoice,
      estimateType: typeof r.estimateType === 'string' ? r.estimateType : null,
      vatMode: typeof r.vatMode === 'string' ? r.vatMode : null,
      subtotal: isNum(r.subtotal) ? r.subtotal : null,
      total: isNum(r.total) ? r.total : null,
      lines: cleanLines(r.lines),
    };
  }
  const rows = cleanLines(basis.rows);
  if (!rows.length) return null;
  const main = basis.main as { kind?: string } | null | undefined;
  return {
    pyeong: isNum(basis.pyeong) ? basis.pyeong : post.pyeong,
    scope: basis.partial === true ? 'partial' : null,
    scopeChoice: basis.partial === true ? 'partial' : scopeChoice,
    estimateType: main?.kind === 'turnkey' ? 'turnkey' : null,
    vatMode: null,
    subtotal: null,
    total: isNum(basis.total) ? basis.total : null,
    lines: rows,
    // 답변기가 12줄 넘는 견적을 "○○ 합계" 줄로 묶어 둔 경우
    grouped: rows.every(l => / 합계$/.test(l.n)),
  };
}

/** 개발 서버 캡처용: 시험 자료에서 글 번호로 입력 찾기 */
function fixtureInput(postId: number, post: PostLike): ReportInput | null {
  if (process.env.NODE_ENV === 'production' || process.env.ASK_REPORT_FIXTURE !== '1') return null;
  try {
    const file = path.join(process.cwd(), 'src', 'lib', 'ask', 'report', '__fixtures__', 'ask-inputs.json');
    const all = JSON.parse(fs.readFileSync(file, 'utf8')) as { id: string; input: ReportInput }[];
    const hit = all.find(x => x.id === `ask-${postId}#0`);
    return hit ? { ...hit.input, scopeChoice: post.trades.includes('전체 올수리') ? 'full' : null } : null;
  } catch {
    return null;
  }
}

export function reportFor(basis: Record<string, unknown> | null | undefined, post: PostLike): Report | null {
  if (!reportEnabled()) return null;
  const input = fixtureInput(post.id, post) ?? (basis ? inputFromBasis(basis, post) : null);
  if (!input) return null;
  const r = buildReport(input, sise, rates as ReportRates, isPublished);
  return hasContent(r) ? r : null;
}
