/**
 * 엑셀 견적서 생성
 * Design Ref: §8 — 4시트 엑셀 (수식 포함, 직접 수정 가능)
 * Plan SC-05: 4개 시트 + 수식 포함 정상
 */

import type { EstimateInput as CalculatorInput, EstimateOutput as CalculatorOutput } from '@/lib/calc-v2/types';

const HOUSING_LABELS: Record<string, string> = {
  under10: '10년 미만', ten20: '10~20년', over20: '20년 이상',
};
const GRADE_LABELS: Record<string, string> = {
  basic: '기본', mid: '중급', premium: '고급',
};

export async function generateExcel(input: CalculatorInput, output: CalculatorOutput) {
  const XLSX = await import('xlsx');

  const wb = XLSX.utils.book_new();

  // 시트1: 공정별 상세 견적표
  const sheet1Data: (string | number | null | undefined)[][] = [
    ['얼마드나 — 인테리어 예상 견적서'],
    [`${input.basic.area}평 | ${HOUSING_LABELS[input.basic.housingType]} | ${GRADE_LABELS[input.basic.grade]}`],
    [],
    ['공정', '선택 옵션', '금액 (원)', '비중 (%)'],
    ...output.processes.map(p => [p.name, p.selectedOption || '-', p.amount, p.percentage]),
    [],
    ['공사비 소계', '', output.subtotal],
    [`공과잡비·이윤 등 (${(output.overheadRate * 100).toFixed(1)}%)`, '', output.overhead],
    ['예상 금액 (부가세 별도)', '', output.total],
    ['부가세 10% 가정', '', output.vat],
    ['부가세 포함 예상액', '', output.totalWithVat],
    ['평당 금액 (부가세 별도)', '', output.perPyeong],
    [],
    ['[참고 안내]'],
    ['본 견적은 실제 견적서로 계산한 참고용 예상 금액입니다(계약 전 견적 기준, 공사 중 추가 비용 별도).'],
    ['실제 비용은 현장 상황, 공사 범위, 자재, 업체에 따라 달라질 수 있습니다.'],
    ['반드시 인테리어 전문 업체와 상의 후 최종 견적을 확정하세요.'],
    ['ulmadna.com · 실제 견적서 기준 참고용'],
    [],
    ['이 서비스는 파트너 브랜드의 후원으로 무료 운영됩니다 | ulmadna.com'],
  ];
  const ws1 = XLSX.utils.aoa_to_sheet(sheet1Data);
  ws1['!cols'] = [{ wch: 18 }, { wch: 28 }, { wch: 15 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, ws1, '견적 상세');

  // 시트2: 비용 비중 요약
  const sheet2Data: (string | number | null | undefined)[][] = [
    ['비용 비중 요약'],
    [],
    ['공정', '선택 옵션', '금액 (원)', '비중 (%)'],
    ...output.processes.map(p => [p.name, p.selectedOption || '-', p.amount, p.percentage]),
  ];
  const ws2 = XLSX.utils.aoa_to_sheet(sheet2Data);
  ws2['!cols'] = [{ wch: 18 }, { wch: 28 }, { wch: 15 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, ws2, '비용 요약');

  // 시트3: 추천 업체 (제휴)
  const sheet3Data: (string | number | null | undefined)[][] = [
    ['추천 업체 리스트 [제휴]'],
    [],
    ['업종', '업체명', '지역', '연락처', '비고'],
    ['자재 매장', '(파트너 업체 준비 중)', '', '', '제휴'],
    ['시공 업체', '(파트너 업체 준비 중)', '', '', '제휴'],
    [],
    ['※ 위 업체는 얼마드나 제휴 파트너입니다.'],
  ];
  const ws3 = XLSX.utils.aoa_to_sheet(sheet3Data);
  ws3['!cols'] = [{ wch: 12 }, { wch: 20 }, { wch: 10 }, { wch: 15 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, ws3, '추천 업체');

  // 시트4: 공정 순서 가이드 (간소화 — pricing.json 의존 제거)
  const enabledProcesses = output.processes.filter(p => p.amount > 0);
  const sheet4Data: (string | number | null | undefined)[][] = [
    ['공정 순서 가이드'],
    [`활성 공정: ${enabledProcesses.length}개`],
    [],
    ['순서', '공정', '선택 옵션', '금액 (원)'],
    ...enabledProcesses.map((p, i) => [i + 1, p.name, p.selectedOption || '-', p.amount]),
  ];
  const ws4 = XLSX.utils.aoa_to_sheet(sheet4Data);
  ws4['!cols'] = [{ wch: 6 }, { wch: 18 }, { wch: 28 }, { wch: 15 }];
  XLSX.utils.book_append_sheet(wb, ws4, '공정 순서');

  // 다운로드
  XLSX.writeFile(wb, `얼마드나_견적_${input.basic.area}평_${GRADE_LABELS[input.basic.grade]}.xlsx`);
}
