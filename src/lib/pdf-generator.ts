/**
 * PDF 견적 리포트 생성
 * html2canvas → jsPDF 방식 (A4 HTML 템플릿)
 *
 * 2026-12-28 고침
 *  - 금액은 부가세 포함. 표는 원 단위로 적어 공정 → 공사비 → 공과잡비 → 부가세 → 합계가 그대로 더해진다.
 *  - 견적서를 줄 단위 조각으로 만들어 쪽을 나눈다(줄 가운데가 잘리지 않음). 조금 넘치는 정도면 글자를 살짝 줄여 한 쪽에 담는다.
 *  - 그림을 압축해 넣는다(전에는 압축 없는 8~13MB).
 *  - "견적서에 따로 적히는 항목"을 같이 적는다.
 */

import type { EstimateInput as CalculatorInput, EstimateOutput as CalculatorOutput } from '@/lib/calc-v2/types';
import { pricebook } from '@/lib/calc-v2/pricebook';
import { perPyeongWithVat } from '@/lib/calc-v2/vat';
import { formatPerPyeong, formatRawWon, formatWon, formatWonExact, formatPercent } from './format';

/**
 * 견적서 하단 추천 줄(2026-10-29) — 토탈 인테리어 스폰서(AD-T) 광고주 상호·전화 한 줄(그림 없음).
 * 없으면(광고 스위치 꺼짐·산 업체 없음) 기존 하단 상자를 그대로 둔다.
 */
export interface PdfSponsorLine {
  name: string;
  phone?: string | null;
}

/** HTML 에 넣을 글자 안전 처리(상호·전화는 관리자가 적은 값이지만 그래도 막는다) */
function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const HOUSING_LABELS: Record<string, string> = {
  under10: '10년 미만', ten20: '10년 이상', over20: '10년 이상', // 2026-12-22 두 가지로(예전 10~20년 저장분도 10년 이상)
};

/** A4 세로 ÷ 가로 */
const A4_RATIO = 297 / 210;
const PAD_X = 44;
const PAD_Y = 36;
/** 견적서 폭(px) 후보 — 앞에서부터 한 쪽에 들어가는 폭을 쓴다. 폭이 넓을수록 종이에서는 글자가 작아진다(890 = 89% 크기) */
const PAGE_WIDTHS = [794, 840, 890];
/** 한 쪽 그림의 가로 점 수 — A4 기준 약 220dpi */
const IMAGE_WIDTH = 1820;

/** 견적서 한 조각. 쪽은 조각과 조각 사이에서만 나뉜다 */
interface Block {
  html: string;
  /** 다음 조각과 같은 쪽에 있어야 한다(표 머리줄) */
  keepWithNext?: boolean;
}

/**
 * 조각 높이들을 쪽으로 나눈다 → 쪽마다 조각 번호 목록.
 * 마지막 쪽이 거의 비면(쪽의 35% 미만) 앞쪽 끝 조각을 넘겨 채운다.
 */
export function paginate(blocks: { height: number; keepWithNext?: boolean }[], capacity: number): number[][] {
  const pages: number[][] = [];
  const heightOf = (page: number[]) => page.reduce((s, i) => s + blocks[i].height, 0);
  /** 쪽 끝이 "다음과 붙어 있어야 하는 조각"이면 다음 쪽으로 넘긴다 */
  const moveTail = (from: number[], to: number[]) => {
    while (from.length > 1 && blocks[from[from.length - 1]].keepWithNext) to.unshift(from.pop()!);
  };
  let page: number[] = [];
  blocks.forEach((b, i) => {
    if (page.length > 0 && heightOf(page) + b.height > capacity) {
      const next: number[] = [];
      moveTail(page, next);
      pages.push(page);
      page = next;
    }
    page.push(i);
  });
  if (page.length > 0) pages.push(page);

  if (pages.length > 1) {
    const last = pages[pages.length - 1];
    const before = pages[pages.length - 2];
    while (before.length > 1 && heightOf(last) < capacity * 0.35 && heightOf(last) + blocks[before[before.length - 1]].height <= capacity) {
      last.unshift(before.pop()!);
      moveTail(before, last);
    }
  }
  return pages;
}

function buildBlocks(input: CalculatorInput, output: CalculatorOutput, sponsor?: PdfSponsorLine | null): Block[] {
  const cols = 'display:grid;grid-template-columns:120px 1fr 104px 56px;column-gap:10px;align-items:center;padding:5px 10px;';
  const won = (v: number) => `${formatRawWon(v)}원`;
  const [from, to] = pricebook.meta.period;
  const month = (d: string) => `${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월`;

  /** 합계 쪽 한 줄 */
  const sum = (label: string, value: number, style = '') => `
    <div style="${cols}grid-template-columns:1fr 160px 56px;font-size:12px;${style}">
      <span>${label}</span><span style="text-align:right;">${won(value)}</span><span></span>
    </div>`;

  const blocks: Block[] = [
    {
      html: `
  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
    <div>
      <span style="font-size:22px;font-weight:700;color:#5c3a21;">얼마드나</span>
      <span style="font-size:13px;color:#777;margin-left:8px;">ulmadna.com</span>
    </div>
    <span style="font-size:14px;color:#8a6a35;font-weight:600;">인테리어 예상 견적서</span>
  </div>
  <div style="height:2px;background:#5c3a21;margin-bottom:14px;"></div>
  <div style="background:#5c3a21;border-radius:12px;padding:16px 24px;margin-bottom:16px;color:#fff;display:flex;align-items:flex-end;justify-content:space-between;">
    <div>
      <div style="font-size:12px;color:#e3cda1;">예상 금액 (부가세 포함)</div>
      <div style="font-size:28px;font-weight:800;line-height:1.35;">${formatWon(output.totalWithVat)}</div>
    </div>
    <div style="text-align:right;font-size:13px;line-height:1.7;">
      <div style="font-weight:700;">${input.basic.area}평 · ${HOUSING_LABELS[input.basic.housingType]}</div>
      <div>평당 ${formatPerPyeong(perPyeongWithVat(output.total, input.basic.area))}</div>
    </div>
  </div>`,
    },
    {
      keepWithNext: true,
      html: `
  <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
    <span style="font-size:13px;font-weight:700;color:#5c3a21;">공정별 견적 상세</span>
    <span style="font-size:10px;color:#777;">공정 금액은 부가세 전</span>
  </div>
  <div style="${cols}background:#faf7f2;font-size:10px;color:#777;">
    <span>공정</span><span>선택 옵션</span><span style="text-align:right;">금액</span><span style="text-align:right;">비중</span>
  </div>`,
    },
    ...output.processes.filter((p) => p.amount > 0).map((p) => ({
      html: `
  <div data-pdf-row style="${cols}border-bottom:1px solid #f0ebe3;font-size:12px;">
    <span>${esc(p.name)}</span>
    <span style="font-size:11px;line-height:1.45;color:#666;word-break:keep-all;overflow-wrap:anywhere;">${esc(p.selectedOption || '-')}</span>
    <span style="text-align:right;">${won(p.amount)}</span>
    <span style="text-align:right;color:#777;">${formatPercent(p.percentage)}</span>
  </div>`,
    })),
    {
      html: `
  <div data-pdf-row style="margin-bottom:16px;">
    ${sum('공사비', output.subtotal, 'background:#faf7f2;font-weight:700;color:#5c3a21;')}
    ${sum(`공과잡비·이윤 등 ${(output.overheadRate * 100).toFixed(1)}%`, output.overhead)}
    ${sum('부가세 10%', output.vat)}
    ${sum('합계 (부가세 포함)', output.totalWithVat, 'border-top:2px solid #5c3a21;font-size:14px;font-weight:800;color:#5c3a21;')}
  </div>`,
    },
    {
      html: `
  <div data-pdf-row style="margin-bottom:14px;">
    <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
      <span style="font-size:13px;font-weight:700;color:#5c3a21;">견적서에 따로 적히는 항목</span>
      <span style="font-size:10px;color:#777;">합계에 더하지 않은 참고값 · 부가세 전</span>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;column-gap:28px;border-top:1px solid #f0ebe3;">
      ${pricebook.meta.separateLines.map((r) => `
      <div style="display:grid;grid-template-columns:1fr 40px 64px;padding:4px 10px;border-bottom:1px solid #f0ebe3;font-size:11px;">
        <span>${esc(r.label)}</span><span style="text-align:right;font-weight:700;color:#5c3a21;">${r.rate}%</span><span style="text-align:right;color:#666;">${formatWonExact(r.median)}</span>
      </div>`).join('')}
    </div>
    <div style="font-size:10px;color:#777;margin-top:4px;">올수리 견적 ${formatRawWon(pricebook.meta.counts.full)}장 중 따로 적힌 비율 · 금액은 적힌 견적의 중앙값</div>
  </div>`,
    },
    {
      html: `
  <div style="font-size:10px;color:#888;line-height:1.5;margin-bottom:12px;">
    [참고 안내] 실제 견적서로 계산한 참고용 예상 금액입니다(계약 전 견적 기준, 공사 중 추가 비용 별도).
    실제 비용은 현장 상황, 공사 범위, 자재, 업체에 따라 달라질 수 있습니다.
    반드시 인테리어 전문 업체와 상의 후 최종 견적을 확정하세요.
    <br/>ulmadna.com · 올수리 견적 ${formatRawWon(pricebook.meta.counts.clean)}장 기준 · ${month(from)}~${month(to)}
  </div>`,
    },
    {
      // 토탈 인테리어 스폰서가 있으면 상호·전화 한 줄, 없으면 기존 안내
      html: sponsor ? `
  <div style="border:1px solid #e8dcc8;border-radius:8px;padding:10px 16px;text-align:center;font-size:11px;color:#5c3a21;">
    <span style="font-size:9px;color:#777;margin-right:6px;">광고</span>토탈 인테리어 스폰서 · <b>${esc(sponsor.name)}</b>${sponsor.phone ? ` · ${esc(sponsor.phone)}` : ''}
  </div>` : `
  <div style="border:1.5px dashed #c9a96e;border-radius:8px;padding:8px 16px;text-align:center;font-size:10px;color:#8a6a35;">이 서비스는 파트너 브랜드의 후원으로 무료 운영됩니다</div>`,
    },
  ];
  return blocks;
}

export async function generatePdf(input: CalculatorInput, output: CalculatorOutput, sponsor?: PdfSponsorLine | null) {
  const html2canvas = (await import('html2canvas')).default;
  const { default: jsPDF } = await import('jspdf');

  // 화면 밖에 견적서를 그린다
  const container = document.createElement('div');
  container.id = '__pdf_root';
  container.style.cssText = 'position:fixed;left:-9999px;top:0;z-index:-1;';
  // html2canvas 는 글자 높이를 문서에 잠깐 붙인 1px 그림으로 잰다. 사이트 공통 규칙(img 는 블록)이 걸리면
  // 잘못 재서 글자가 줄 아래로 처지므로, 그 그림에만 원래 규칙을 돌려준다(다른 그림에는 영향 없음)
  const metricsFix = document.createElement('style');
  metricsFix.textContent = 'body > div > img[src^="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP"]{display:inline !important}';
  container.appendChild(metricsFix);
  document.body.appendChild(container);

  /** 한 쪽(또는 높이를 재는 긴 종이) */
  const sheet = (width: number, html: string, height?: number) => {
    const el = document.createElement('div');
    el.style.cssText = `width:${width}px;${height ? `height:${height}px;` : ''}padding:${PAD_Y}px ${PAD_X}px;box-sizing:border-box;background:#fff;color:#3c3c3c;line-height:1.6;font-family:'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif;`;
    el.innerHTML = html;
    container.appendChild(el);
    return el;
  };

  try {
    const blocks = buildBlocks(input, output, sponsor);
    // flow-root: 조각 아래 여백까지 높이에 들어가게
    const wrap = (b: Block) => `<div style="display:flow-root;">${b.html}</div>`;
    const measure = (width: number) => {
      const el = sheet(width, blocks.map(wrap).join(''));
      const heights = [...el.children].map((c) => c.getBoundingClientRect().height);
      el.remove();
      return heights;
    };
    const capacityOf = (width: number) => Math.floor(width * A4_RATIO) - PAD_Y * 2;

    // 한 쪽에 들어가는 폭을 찾고, 없으면 원래 폭으로 쪽을 나눈다
    const all = blocks.map((_, i) => i);
    const fit = PAGE_WIDTHS.find((w) => measure(w).reduce((a, b) => a + b, 0) <= capacityOf(w));
    const width = fit ?? PAGE_WIDTHS[0];
    const pages = fit
      ? [all]
      : paginate(measure(width).map((height, i) => ({ height, keepWithNext: blocks[i].keepWithNext })), capacityOf(width));

    const doc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4', compress: true });
    for (const [n, page] of pages.entries()) {
      const el = sheet(width, page.map((i) => wrap(blocks[i])).join(''), Math.floor(width * A4_RATIO));
      const canvas = await html2canvas(el, { scale: IMAGE_WIDTH / width, useCORS: true, backgroundColor: '#ffffff' });
      if (n > 0) doc.addPage();
      // PNG(글자가 뭉개지지 않음)를 압축해 넣는다. 압축을 빼면 한 쪽이 8MB 를 넘는다
      doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 210, 297, undefined, 'FAST');
    }
    doc.save(`얼마드나_견적_${input.basic.area}평.pdf`);
  } finally {
    container.remove();
  }
}
