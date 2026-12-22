import { describe, expect, it } from 'vitest';
import { answerWithoutPosition, scrubVendor, summaryWithoutPosition } from './answerText';

// 운영 글 48의 답변 꼴(2026-12-22) — 리포트가 붙으면 순위·범위 숫자가 빠지고 설명·물어볼 것만 남아야 한다
const MD = `최근 6개월·전체 지역·25~30평 조건의 올수리(턴키) 견적서 26건과 견주면, 받으신 전체 금액 4,778만원은 통상범위 3,258만~5,098만원 안에 들면서도 중간값 4,083만원보다 위쪽이에요.

**4,778만원** · 비슷한 견적 26건 중 상위 33% · 통상 범위 3,258만~5,098만원

| 항목 | 받은 견적 | 통상 범위 | 판단 |
|---|---|---|---|
| 철거 합계 | 215만 | 160만~320만 | 범위 안 |

창호(샷시) 합계 1,410만원은 통상범위 495만~898만원의 위쪽 끝보다 57% 높아요. 가성비 자재로 요청하신 조건과 달리 창호 자재 등급이 높게 책정됐을 가능성이 있어요. 나머지 줄은 범위 안이에요.

**업체에 물어볼 것.**
- 창호(샷시) 견적에 적용된 자재 브랜드와 등급이 무엇인지 확인해 보세요.
- 후드와 싱크볼이 범위보다 낮게 잡혀 있으니 모델을 확인해 보세요.`;

describe('answerWithoutPosition', () => {
  const out = answerWithoutPosition(MD);
  it('순위·백분위·통상 범위·표를 뺀다', () => {
    expect(out).not.toMatch(/상위|하위|\d+%|통상\s*범위|중간값|\|/);
    expect(out).not.toMatch(/26건/);
    expect(out).not.toMatch(/범위 안/);
  });
  it('설명 문장과 물어볼 것은 남긴다', () => {
    expect(out).toContain('창호 자재 등급이 높게 책정됐을 가능성이 있어요.');
    expect(out).toContain('**업체에 물어볼 것.**');
    expect(out).toContain('- 창호(샷시) 견적에 적용된 자재 브랜드와 등급이 무엇인지 확인해 보세요.');
    expect(out).not.toContain('범위보다 낮게');
  });
  it('공사 범위라는 뜻의 "범위"는 남긴다', () => {
    expect(answerWithoutPosition('철거 범위나 목공 작업량이 적게 잡혔을 수 있어요.')).toBe('철거 범위나 목공 작업량이 적게 잡혔을 수 있어요.');
  });
  it('남는 문장이 없는 **판단.** 문단은 통째로 뺀다', () => {
    expect(answerWithoutPosition('**판단.** 도배 합계 280만원은 범위 안이에요.')).toBe('');
  });
});

describe('scrubVendor', () => {
  it('법인 표시가 붙은 상호와 [업체] 자리표를 지운다', () => {
    const s = scrubVendor('샷시 (주)한빛창호 견적 · ㈜가나 · 다라인테리어㈜ 목공 · [업체] 소계');
    expect(s).not.toMatch(/한빛창호|가나|다라인테리어|\[업체\]|\(주\)|㈜/);
  });
  it('자재 브랜드·"업체에 물어볼 것"은 건드리지 않는다', () => {
    expect(scrubVendor('KCC 창호 · LX 벽지 · 업체에 물어볼 것')).toBe('KCC 창호 · LX 벽지 · 업체에 물어볼 것');
  });
});

describe('summaryWithoutPosition', () => {
  it('목록 요약에서 순위·범위 조각만 뺀다', () => {
    expect(summaryWithoutPosition('4,778만원 · 비슷한 견적 26건 중 상위 33% · 통상 범위 3,258만~5,098만원')).toBe('4,778만원');
    expect(summaryWithoutPosition('6,454만원 · 항목 10줄을 견줬고 8줄이 범위 밖이에요')).toBe('6,454만원');
  });
});
