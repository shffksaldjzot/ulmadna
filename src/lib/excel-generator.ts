/**
 * 엑셀 견적서 생성 — 시트 2개(견적 상세 · 공정 순서)
 *
 * 2026-12-28 고침
 *  - 합계는 부가세 포함이고 전부 수식이다: 공정 금액을 고치면 공사비·공과잡비·부가세·합계·평당·비중이 따라 바뀐다.
 *  - 금액 칸은 천 단위 쉼표, 비중 칸은 % 서식. 긴 선택 옵션은 맨 오른쪽 열에 둬서 잘리지 않는다.
 *  - "견적서에 따로 적히는 항목"을 합계 아래에 적는다(더하지 않음).
 *  - 뺀 것: "추천 업체" 시트(업체 없이 "준비 중"만 나갔다), 첫 시트와 똑같던 "비용 요약" 시트.
 */

import type { CellObject, WorkSheet } from 'xlsx';
import type { EstimateInput as CalculatorInput, EstimateOutput as CalculatorOutput } from '@/lib/calc-v2/types';
import { pricebook } from '@/lib/calc-v2/pricebook';
import { perPyeongWithVat, VAT_RATE } from '@/lib/calc-v2/vat';

const HOUSING_LABELS: Record<string, string> = {
  under10: '10년 미만', ten20: '10년 이상', over20: '10년 이상', // 2026-12-22 두 가지로(예전 10~20년 저장분도 10년 이상)
};

const WON = '#,##0';
const PCT = '0.0%';
const DETAIL = '견적 상세';

type Cell = string | number | CellObject | null;
const num = (v: number, z: string): CellObject => ({ t: 'n', v, z });
/** 수식 칸 — v 는 미리 계산해 둔 값(수식을 다시 계산하지 않는 뷰어에서도 숫자가 보이게) */
const formula = (f: string, v: number, z: string): CellObject => ({ t: 'n', f, v, z });

/** 통합 문서를 만든다(내려받기와 나눠 둔 것은 시험에서 내용을 보려고) */
export async function buildWorkbook(input: CalculatorInput, output: CalculatorOutput) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const { area, housingType } = input.basic;
  const lines = output.processes.filter((p) => p.amount > 0);

  // ── 시트 1: 견적 상세 ──
  const rows: Cell[][] = [
    ['얼마드나 — 인테리어 예상 견적서'],
    [`${area}평 | ${HOUSING_LABELS[housingType]}`],
    [],
    ['공정 (부가세 전)', '금액 (원)', '비중', '선택 옵션'],
  ];
  const first = rows.length + 1; // 엑셀 줄 번호는 1부터
  const last = first + lines.length - 1;
  const [sub, over, vat, total] = [last + 1, last + 2, last + 3, last + 4];
  lines.forEach((p, i) => {
    rows.push([p.name, num(p.amount, WON), formula(`B${first + i}/B$${sub}`, p.amount / output.subtotal, PCT), p.selectedOption || '-']);
  });
  rows.push(
    ['공사비', formula(`SUM(B${first}:B${last})`, output.subtotal, WON)],
    [`공과잡비·이윤 등 ${(output.overheadRate * 100).toFixed(1)}%`, formula(`ROUND(B${sub}*${output.overheadRate},0)`, output.overhead, WON)],
    ['부가세 10%', formula(`ROUND((B${sub}+B${over})*${VAT_RATE},0)`, output.vat, WON)],
    ['합계 (부가세 포함)', formula(`B${sub}+B${over}+B${vat}`, output.totalWithVat, WON)],
    ['평당 (부가세 포함)', formula(`ROUND(B${total}/${area},0)`, perPyeongWithVat(output.total, area), WON)],
    [],
    ['견적서에 따로 적히는 항목', '금액 (원)', '적힌 비율', '합계에 더하지 않은 참고값 · 부가세 전'],
    ...pricebook.meta.separateLines.map((r): Cell[] => [r.label, num(r.median, WON), num(r.rate / 100, '0%')]),
    [`올수리 견적 ${pricebook.meta.counts.full.toLocaleString('ko-KR')}장 중 따로 적힌 비율 · 금액은 적힌 견적의 중앙값`],
    [],
    ['[참고 안내]'],
    ['본 견적은 실제 견적서로 계산한 참고용 예상 금액입니다(계약 전 견적 기준, 공사 중 추가 비용 별도).'],
    ['실제 비용은 현장 상황, 공사 범위, 자재, 업체에 따라 달라질 수 있습니다.'],
    ['반드시 인테리어 전문 업체와 상의 후 최종 견적을 확정하세요.'],
    [`ulmadna.com · 올수리 견적 ${pricebook.meta.counts.clean.toLocaleString('ko-KR')}장 기준`],
    [],
    ['이 서비스는 파트너 브랜드의 후원으로 무료 운영됩니다 | ulmadna.com'],
  );
  const detail: WorkSheet = XLSX.utils.aoa_to_sheet(rows);
  detail['!cols'] = [{ wch: 26 }, { wch: 15 }, { wch: 10 }, { wch: 60 }];
  XLSX.utils.book_append_sheet(wb, detail, DETAIL);

  // ── 시트 2: 공정 순서 — 공사가 진행되는 차례(단가표의 묶음 차례). 금액은 시트 1 칸을 그대로 따라간다 ──
  const orderOf = new Map(pricebook.groups.map((g, i) => [g.id, i]));
  const inOrder = lines.map((p, i) => ({ p, row: first + i })).sort((a, b) => orderOf.get(a.p.id)! - orderOf.get(b.p.id)!);
  const order: WorkSheet = XLSX.utils.aoa_to_sheet([
    ['공정 순서 가이드'],
    [],
    ['순서', '공정 (부가세 전)', '금액 (원)', '선택 옵션'],
    ...inOrder.map(({ p, row }, i): Cell[] => [i + 1, p.name, formula(`'${DETAIL}'!B${row}`, p.amount, WON), p.selectedOption || '-']),
  ]);
  order['!cols'] = [{ wch: 6 }, { wch: 20 }, { wch: 15 }, { wch: 60 }];
  XLSX.utils.book_append_sheet(wb, order, '공정 순서');

  return wb;
}

export async function generateExcel(input: CalculatorInput, output: CalculatorOutput) {
  const [XLSX, wb] = await Promise.all([import('xlsx'), buildWorkbook(input, output)]);
  XLSX.writeFile(wb, `얼마드나_견적_${input.basic.area}평.xlsx`);
}
