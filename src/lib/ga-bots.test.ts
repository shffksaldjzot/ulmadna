// 봇 지문 필터 시험(2026-12-25)
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import defs from './ga-bot-fingerprints.json';
import { BOT_FINGERPRINTS, botExclusionFilter, countRequestDims, withBotExclusion } from './ga-bots';

describe('봇 지문 필터', () => {
  it('지문마다 EXACT 칸을 AND 로 묶어 notExpression(orGroup) 하나로 만든다', () => {
    const f = botExclusionFilter() as { notExpression: { orGroup: { expressions: unknown[] } } };
    expect(BOT_FINGERPRINTS.length).toBeGreaterThan(0);
    expect(f.notExpression.orGroup.expressions).toHaveLength(BOT_FINGERPRINTS.length);
    expect(JSON.stringify(f)).toContain('"matchType":"EXACT"');
  });

  it('기존 필터가 있으면 AND 로 묶고, 없으면 봇 필터만', () => {
    const base = { filter: { fieldName: 'country', stringFilter: { value: 'South Korea' } } };
    const m = withBotExclusion(base, [{ name: 'region' }]) as { andGroup: { expressions: unknown[] } };
    expect(m.andGroup.expressions[0]).toEqual(base);
    expect(withBotExclusion(undefined, [{ name: 'date' }])).toEqual(botExclusionFilter());
  });

  it('측정기준이 9개를 넘게 되면 봇 필터를 붙이지 않는다', () => {
    const dims = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name) => ({ name }));
    expect(countRequestDims(dims, botExclusionFilter())).toBeGreaterThan(9);
    expect(withBotExclusion(undefined, dims)).toBeUndefined();
  });

  it('지문은 측정기준 이름 3종 안에서만 정의한다(9개 제한 여유)', () => {
    const names = new Set(BOT_FINGERPRINTS.flatMap((fp) => Object.keys(fp.match)));
    expect(names.size).toBeLessThanOrEqual(3);
  });

  // 블로그 파이프라인 사본과 같아야 한다(사본이 있는 PC 에서만 비교 — 배포 빌드 환경엔 없다)
  const copy = path.resolve(process.cwd(), '..', 'blog_pipeline', 'src', 'ga-bot-fingerprints.json');
  it.skipIf(!fs.existsSync(copy))('blog_pipeline 사본과 지문(match)이 같다', () => {
    const other = JSON.parse(fs.readFileSync(copy, 'utf8')) as typeof defs;
    const pick = (d: typeof defs) => d.fingerprints.map((fp) => ({ id: fp.id, match: fp.match }));
    expect(pick(other)).toEqual(pick(defs));
  });
});
