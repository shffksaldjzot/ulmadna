// 전국 고정 슬롯 자리 도우미 시험 — 2026-12-22 (컨설팅 배너 노출 자리 확대)
import { describe, expect, it } from 'vitest';
import {
  houseClickKind,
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
