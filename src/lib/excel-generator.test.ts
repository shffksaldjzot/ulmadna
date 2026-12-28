// 엑셀 견적서 시험(2026-12-28)
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { applyArea, calculate, createDefaultInput } from './calc-v2/engine';
import { pricebook } from './calc-v2/pricebook';
import { buildWorkbook } from './excel-generator';

describe('엑셀 견적서', async () => {
  const input = applyArea(createDefaultInput(), 34);
  const output = calculate(input);
  // 파일로 썼다가 다시 읽어 확인한다
  const wb = XLSX.read(XLSX.write(await buildWorkbook(input, output), { type: 'buffer', bookType: 'xlsx' }), { cellNF: true });
  const ws = wb.Sheets['견적 상세'];
  const labels = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, blankrows: true }).map((r) => r[0]);
  const at = (label: string) => ws[`B${labels.findIndex((l) => l?.startsWith(label)) + 1}`] as XLSX.CellObject;

  it('시트는 둘이고 "준비 중" 글자가 없다', () => {
    expect(wb.SheetNames).toEqual(['견적 상세', '공정 순서']);
    expect(JSON.stringify(wb.Sheets)).not.toContain('준비 중');
  });

  it('공사비·공과잡비·부가세·합계·평당은 수식이고 값은 계산기와 같다', () => {
    const want = { 공사비: output.subtotal, 공과잡비: output.overhead, 부가세: output.vat, '합계 (부가세 포함)': output.totalWithVat, 평당: Math.round(output.totalWithVat / 34) };
    for (const [label, v] of Object.entries(want)) {
      expect(at(label).f, label).toBeTruthy();
      expect(at(label).v, label).toBe(v);
      expect(at(label).z, label).toBe('#,##0');
    }
  });

  it('SUM 범위가 공정 줄 전부와 꼭 맞는다', () => {
    const [, a, b] = at('공사비').f!.match(/SUM\(B(\d+):B(\d+)\)/)!.map(Number);
    let s = 0;
    for (let r = a; r <= b; r++) s += ws[`B${r}`].v as number;
    expect(b - a + 1).toBe(output.processes.length);
    expect(s).toBe(output.subtotal);
  });

  it('따로 적히는 항목이 모두 있다', () => {
    for (const r of pricebook.meta.separateLines) expect(at(r.label).v).toBe(r.median);
  });

  it('공정 순서 시트는 공사 차례대로다', () => {
    const names = XLSX.utils.sheet_to_json<string[]>(wb.Sheets['공정 순서'], { header: 1 }).slice(2).map((r) => r[1]).filter(Boolean);
    const order = pricebook.groups.map((g) => g.label).filter((l) => names.includes(l));
    expect(names.filter((n) => order.includes(n))).toEqual(order);
  });
});
