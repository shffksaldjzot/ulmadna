// 답변 알림 — 휴대폰 번호 다듬기·가리기 시험 (2026-12-22)
import { describe, expect, it } from 'vitest';
import { formatPhoneInput, maskPhone, maskPhoneInText, normalizeKrMobile, phoneLast4 } from '../phone';

describe('normalizeKrMobile', () => {
  it('여러 표기를 숫자 11자리로', () => {
    expect(normalizeKrMobile('010-1234-5678')).toBe('01012345678');
    expect(normalizeKrMobile('010 1234 5678')).toBe('01012345678');
    expect(normalizeKrMobile('+82 10-1234-5678')).toBe('01012345678'); // 카카오 사용자 정보 꼴
    expect(normalizeKrMobile('+82 010-1234-5678')).toBe('01012345678');
    expect(normalizeKrMobile('011-123-4567')).toBe('0111234567');
  });
  it('휴대폰이 아니면 null', () => {
    expect(normalizeKrMobile('02-123-4567')).toBeNull();
    expect(normalizeKrMobile('010-123-4567')).toBeNull(); // 010은 11자리만
    expect(normalizeKrMobile('0101234567890')).toBeNull();
    expect(normalizeKrMobile('')).toBeNull();
    expect(normalizeKrMobile(undefined)).toBeNull();
    expect(normalizeKrMobile('015-1234-5678')).toBeNull();
  });
});

describe('가리기', () => {
  it('뒤 4자리만 보인다', () => {
    expect(maskPhone('01012345678')).toBe('010-****-5678');
    expect(phoneLast4('010-1234-5678')).toBe('5678');
  });
  it('글 속 번호를 *** 로', () => {
    const t = maskPhoneInText('to=01012345678 실패, 010-9876-5432, +82 10-1111-2222');
    expect(t).not.toMatch(/\d{4}-?\d{4}/);
    expect(t).toContain('***');
  });
  it('입력 칸 모양', () => {
    expect(formatPhoneInput('01012345678')).toBe('010-1234-5678');
    expect(formatPhoneInput('0101')).toBe('010-1');
    expect(formatPhoneInput('010-12a34')).toBe('010-1234');
  });
});
