// 전국 고정 슬롯 자리 도우미 시험 — 2026-12-22 (컨설팅 배너 노출 자리 확대)
// 2026-12-22(2차): 문구 7종 무작위 노출·문구별 클릭 종류 시험 추가
import { describe, expect, it } from 'vitest';
import {
  HOUSE_PLACES,
  HOUSE_VARIANTS,
  houseClickKind,
  houseVariantAlt,
  parseHouseVariant,
  pickHouseVariant,
  isConsultingPost,
  parseHousePlace,
  splitAfterFirstParagraph,
} from '../houseSlots';

describe('isConsultingPost', () => {
  it('cta 가 consulting 이면 컨설팅 글', () => {
    expect(isConsultingPost({ cta: 'consulting', tags: [] })).toBe(true);
  });
  it('태그에 하자·견적·계약·감리·분쟁 낱말이 있으면 컨설팅 글', () => {
    expect(isConsultingPost({ cta: null, tags: ['인테리어 하자'] })).toBe(true);
    expect(isConsultingPost({ cta: 'sink-cabinet', tags: ['견적서 보는 법'] })).toBe(true);
    expect(isConsultingPost({ cta: null, tags: ['계약서'] })).toBe(true);
    expect(isConsultingPost({ cta: null, tags: ['감리'] })).toBe(true);
    expect(isConsultingPost({ cta: null, tags: ['분쟁조정'] })).toBe(true);
  });
  it('그 밖의 글은 아님', () => {
    expect(isConsultingPost({ cta: 'fridge-cabinet', tags: ['냉장고장', '주방'] })).toBe(false);
  });
});

describe('place → 집계 종류', () => {
  it('목록에 있는 자리만 받는다', () => {
    expect(parseHousePlace('blog-mid')).toBe('blog-mid');
    expect(parseHousePlace('evil')).toBeNull();
    expect(parseHousePlace(null)).toBeNull();
  });
  it('자리를 알면 꼬리를 붙이고 모르면 예전 값', () => {
    expect(houseClickKind('home')).toBe('house_incon_home');
    expect(houseClickKind(null)).toBe('house_incon');
  });
});

describe('splitAfterFirstParagraph', () => {
  it('첫 문단 뒤에서 나눈다', () => {
    const r = splitAfterFirstParagraph('<p>가</p><p>나</p><h2>다</h2>');
    expect(r).toEqual(['<p>가</p>', '<p>나</p><h2>다</h2>']);
  });
  it('목록·인용 안의 문단은 건너뛴다', () => {
    const r = splitAfterFirstParagraph('<ul><li><p>a</p></li></ul><blockquote><p>b</p></blockquote><p>c</p>');
    expect(r?.[0].endsWith('<p>c</p>')).toBe(true);
  });
  it('다음 소제목 전에 문단이 없으면 소제목 바로 앞', () => {
    const r = splitAfterFirstParagraph('<ul><li>a</li></ul><h2>b</h2><p>c</p>');
    expect(r).toEqual(['<ul><li>a</li></ul>', '<h2>b</h2><p>c</p>']);
  });
  it('나눌 곳이 없으면 null', () => {
    expect(splitAfterFirstParagraph('<ul><li>a</li></ul>')).toBeNull();
  });
});

describe('문구 7종(2026-12-22)', () => {
  it('운영 DB 함수 형식(house_incon_ 뒤 [a-z0-9-] 1~20자)을 모든 자리×문구 조합이 지킨다', () => {
    for (const p of HOUSE_PLACES) {
      for (const v of HOUSE_VARIANTS) {
        expect(houseClickKind(p, v.id)).toMatch(/^house_incon_[a-z0-9-]{1,20}$/);
      }
    }
    expect(houseClickKind('blog-mid', 'v3')).toBe('house_incon_blog-mid-v3');
    expect(houseClickKind(null, 'v3')).toBe('house_incon');
  });
  it('문구 번호는 목록에 있을 때만 받는다', () => {
    expect(parseHouseVariant('v1')).toBe('v1');
    expect(parseHouseVariant('v99')).toBeNull();
    expect(parseHouseVariant('<x>')).toBeNull();
    expect(parseHouseVariant(null)).toBeNull();
  });
  it('번호가 겹치지 않고, 예전 작은 줄·시공 약속 문구가 없다', () => {
    expect(new Set(HOUSE_VARIANTS.map((v) => v.id)).size).toBe(HOUSE_VARIANTS.length);
    for (const v of HOUSE_VARIANTS) {
      expect(v.id).toMatch(/^v\d{1,2}$/);
      const alt = houseVariantAlt(v);
      expect(alt).not.toContain('시공');
      expect(alt).not.toContain('*');
    }
  });
  it('휴대폰 딱지: 기본 "내 편 전문가", 큰 문구에 "내 편"이 있으면 "전국 상담"', () => {
    for (const v of HOUSE_VARIANTS) {
      expect(v.bdg).toBe(v.hl.includes('내 편') ? '전국 상담' : '내 편 전문가');
      expect(houseVariantAlt(v, 'mobile')).toContain(v.bdg);
      expect(houseVariantAlt(v, 'pc')).toContain(v.sub);
    }
  });
  it('이미 떠 있는 문구는 빼고 고른다(한 화면 배너 2개가 다르게)', () => {
    const first = pickHouseVariant(new Set(), () => 0);
    for (let i = 0; i < 20; i++) {
      expect(pickHouseVariant(new Set([first.id]), Math.random).id).not.toBe(first.id);
    }
    const all = new Set(HOUSE_VARIANTS.map((v) => v.id));
    expect(all.has(pickHouseVariant(all, () => 0.999).id)).toBe(true);
  });
});
