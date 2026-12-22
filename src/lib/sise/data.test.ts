// 실제 견적 비교 자료 검사(2026-12-22)
//  - 30건 미만 칸이 페이지로 나가지 않는지
//  - 사례에 금지 정보 칸(원문·이름·주소·단지명·업체명·URL·사진·정확한 날짜)이 없는지
//  - 관련 글이 실제 공개 글인지, 숫자가 앞뒤가 맞는지
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BAND_MIN, SISE_BLOG_BOX, SISE_PUBLISHED, checkItems, pickCases, position, publishedPages, sise } from './data';

const BLOG = path.resolve(process.cwd(), 'content/blog');

describe('실제 견적 비교 자료', () => {
  it('공개 6개가 모두 자료에 있고 30건 이상이다', () => {
    const pages = publishedPages();
    expect(pages.map(p => p.slug)).toEqual(SISE_PUBLISHED.map(s => s.slug));
    expect(pages).toHaveLength(6);
    for (const p of pages) expect(p.page.n).toBeGreaterThanOrEqual(30);
  });

  it('자료 파일 안의 모든 페이지 칸도 30건 이상이다', () => {
    for (const p of sise.pages) expect(p.n, p.slug).toBeGreaterThanOrEqual(sise.meta.rules.minPage);
  });

  it('평형대 칸의 slug 는 30건 이상일 때만 붙는다', () => {
    for (const p of sise.pages)
      for (const b of p.bands) {
        if (b.n < 30) expect(b.slug, `${p.slug} ${b.band}`).toBeNull();
        expect(b.thin).toBe(b.n < 30);
      }
    expect(BAND_MIN).toBe(20);
  });

  it('숫자 순서가 맞고 건수 = 금액 목록 길이 = 막대 합', () => {
    for (const p of sise.pages) {
      expect(p.p10 <= p.p25 && p.p25 <= p.median && p.median <= p.p75 && p.p75 <= p.p90, p.slug).toBe(true);
      expect(p.values).toHaveLength(p.n);
      expect(p.hist.reduce((a, b) => a + b.n, 0), p.slug).toBe(p.n);
      expect(p.hist.length, p.slug).toBeGreaterThanOrEqual(5);
      expect(p.hist.length, p.slug).toBeLessThanOrEqual(8);
    }
  });

  it('사례에는 평형대·분기·금액·분류 이름만 있다(금지 정보 칸 없음)', () => {
    const banned = /https?:|www\.|@|\d{4}-\d{2}-\d{2}|아파트|단지|자이|래미안|힐스테이트|푸르지오|e편한|아이파크|롯데캐슬|인테리어\s*[가-힣]+\s*(점|사)/;
    for (const p of sise.pages)
      for (const c of p.cases) {
        expect(Object.keys(c).sort()).toEqual(['amount', 'band', 'lines', 'when']);
        expect(c.when).toMatch(/^\d{4}년 [1-4]분기$/);
        expect(c.band).toMatch(/^\d0평대$/);
        expect(c.amount % 10).toBe(0);
        for (const l of c.lines) {
          expect(Object.keys(l).sort()).toEqual(['amount', 'label']);
          expect(l.label).not.toMatch(banned);
          expect(l.amount % 10).toBe(0);
        }
      }
  });

  it('페이지에 쓰는 사례는 3~4건, 확인할 것은 최대 3개', () => {
    for (const p of publishedPages()) {
      const c = pickCases(p.page);
      expect(c.length).toBeGreaterThanOrEqual(3);
      expect(c.length).toBeLessThanOrEqual(4);
      expect(checkItems(p.page).length).toBeLessThanOrEqual(3);
    }
  });

  it('관련 글과 박스 글은 실제 공개 글이다', () => {
    const slugs = [
      ...SISE_PUBLISHED.flatMap(s => s.related.map(r => r.href.replace('/blog/', ''))),
      ...Object.keys(SISE_BLOG_BOX),
    ];
    for (const s of slugs) {
      const f = path.join(BLOG, `${s}.md`);
      expect(fs.existsSync(f), s).toBe(true);
      expect(fs.readFileSync(f, 'utf-8')).not.toMatch(/^draft:\s*true/m);
    }
    for (const b of Object.values(SISE_BLOG_BOX)) expect(sise.pages.some(p => p.slug === b.slug)).toBe(true);
  });

  it('내 견적 위치: 가장 싸면 위에서 100%쯤, 가장 비싸면 1%쯤', () => {
    const v = [100, 200, 300, 400];
    expect(position(v, 50).topPercent).toBe(100);
    expect(position(v, 1000).topPercent).toBe(1);
    expect(position(v, 250)).toEqual({ below: 2, above: 2, topPercent: 50 });
  });
});
