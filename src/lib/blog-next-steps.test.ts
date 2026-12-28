// 글 안 "다음 걸음" 설정·자리 심기·예산 칸 숫자 시험(2026-12-22)
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import {
  BUDGET_BASIS_N,
  NEXT_PATHS,
  NEXT_STEPS,
  budgetFor,
  budgetTable,
  markSlots,
  splitSlots,
} from './blog-next-steps';
import { applyArea, calculate, createDefaultInput, pricebook } from './calc-v2/engine';
import { costRowsMan } from './calc-v2/vat';
import { areaFromQuery, PRESET_AREAS } from './calc-v2/areas';
import { publishedPages } from './sise/data';

const BLOG = path.join(process.cwd(), 'content', 'blog');

describe('예산 칸 숫자 = 홈 계산기 같은 평형 기본 상태', () => {
  // 홈 계산기: 빈 입력(createDefaultInput)에서 평형 단추를 누르면 SET_AREA → applyArea 로 기본 묶음이 켜진다(useCalculator)
  for (const { pyeong } of PRESET_AREAS) {
    it(`${pyeong}평`, () => {
      const home = calculate(applyArea(createDefaultInput(), pyeong));
      const box = budgetFor(pyeong);
      // 결과 카드 큰 숫자(부가세 포함, 만원 반올림)·내역 줄과 같다
      const card = costRowsMan(home);
      expect(box.totalMan).toBe(Math.round(home.totalWithVat / 10000));
      expect([box.overheadMan, box.vatMan, box.totalMan]).toEqual([card.overhead, card.vat, card.total]);
      // 묶음 줄 = 홈 "공정별 비용 비중" 줄(이름·순서·금액)
      expect(box.lines.map((l) => [l.id, l.name])).toEqual(home.processes.map((p) => [p.id, p.name]));
      expect(box.lines.map((l) => l.man)).toEqual(home.processes.map((p) => Math.round(p.amount / 10000)));
      // 금액 큰 순
      for (let i = 1; i < box.lines.length; i++) expect(box.lines[i - 1].man).toBeGreaterThanOrEqual(box.lines[i].man);
    });
  }
  it('평형 단추 목록 = 계산기 평형 단추, 34평 포함', () => {
    expect(budgetTable().map((t) => t.area)).toEqual(PRESET_AREAS.map((a) => a.pyeong));
    expect(budgetTable().some((t) => t.area === 34)).toBe(true);
  });
  it('근거 건수 = 계산기 "올수리 견적 N장 기준"', () => {
    expect(BUDGET_BASIS_N).toBe(pricebook.meta.counts.clean);
  });
  it('평형이 바뀌면 합계도 바뀐다', () => {
    expect(budgetFor(24).totalMan).not.toBe(budgetFor(34).totalMan);
  });
});

describe('계산기 주소 평형(?a=)', () => {
  it('읽기', () => {
    expect(areaFromQuery('?a=34')).toBe(34);
    expect(areaFromQuery('?a=34&h=over20')).toBe(34);
    expect(areaFromQuery('')).toBeNull();
    expect(areaFromQuery('?a=5')).toBeNull();
    expect(areaFromQuery('?a=abc')).toBeNull();
    expect(areaFromQuery('?a=99')).toBeNull();
  });
});

describe('자리 심기·자르기', () => {
  const pl = NEXT_STEPS['banself-interior-construction-order'];
  it('표식 뒤에 끼우고, 내려받기 단추는 저장과 같은 줄로 묶는다', () => {
    const html = '<p>a</p><p class="blog-dl"><a href="/x.pdf">PDF</a></p><p>b</p><!--/TABLE_A--><h2>c</h2><!--/TABLE_B--><p class="blog-dl"><a>2</a></p><!--/TABLE_C-->';
    const marked = markSlots(html, pl);
    const pieces = splitSlots(marked, pl);
    const slots = pieces.filter((p) => 'slot' in p) as { slot: number; dl?: string }[];
    expect(slots.map((s) => pl[s.slot].part.kind)).toEqual(['save', 'budget', 'ask', 'sise']);
    expect(slots[0].dl).toBe('<p class="blog-dl"><a href="/x.pdf">PDF</a></p>');
    // 조각을 다시 이으면(부품 자리 빼고) 원래 html 과 같다 — 본문 글은 한 글자도 안 바뀐다
    const rejoined = pieces.map((p) => ('html' in p ? p.html : p.dl ?? '')).join('');
    expect(rejoined).toBe(html);
  });
  it('표식이 없으면 그 부품은 빠진다', () => {
    expect(markSlots('<p>x</p>', pl)).toBe('<p>x</p>');
  });
});

describe('반셀프 글 설정이 실제 자료와 맞는다', () => {
  const slug = 'banself-interior-construction-order';
  const raw = fs.readFileSync(path.join(BLOG, `${slug}.md`), 'utf8');
  it('글에 표식이 있다', () => {
    for (const p of NEXT_STEPS[slug]) if (typeof p.at === 'string' && p.at !== 'end') expect(raw).toContain(p.at);
    expect(raw).toContain('<p class="blog-dl">');
  });
  it('길잡이 걸음의 글이 모두 있고 공개 상태다', () => {
    for (const path_ of Object.values(NEXT_PATHS)) {
      for (const s of path_.steps) {
        if (!s.href.startsWith('/blog/')) continue;
        const f = path.join(BLOG, `${s.href.slice(6)}.md`);
        expect(fs.existsSync(f), s.href).toBe(true);
        expect(matter(fs.readFileSync(f, 'utf8')).data.draft, s.href).not.toBe(true);
      }
    }
    expect(NEXT_PATHS.banself.steps[0].href).toBe(`/blog/${slug}`);
  });
  it('견적 비교 카드 칸이 모두 공개돼 있다', () => {
    const pub = publishedPages().map((p) => p.slug);
    for (const p of NEXT_STEPS[slug]) if (p.part.kind === 'sise') for (const s of p.part.slugs) expect(pub).toContain(s);
  });
});

// ── 계산기 길잡이 상자(2026-12-23) ──
import { GUIDE_SLUGS, findGuideSpot, guideFor, guidePlacements, slotMark } from './blog-next-steps';
import { getPage, isPublished } from './sise/data';

const siseN = (s: string) => (isPublished(s) ? getPage(s)?.n ?? null : null);
const post = (slug: string, calculator: string[] = [], title = '') => ({ slug, title, tags: [], calculator });

describe('길잡이 상자 규칙', () => {
  it('공정 계산기가 붙은 글은 그 계산기(도배 → 바닥재 → 타일 순)', () => {
    expect(guideFor(post('a', ['wallpaper']), siseN).href).toBe('/calc/wallpaper');
    expect(guideFor(post('a', ['mortar', 'flooring']), siseN).href).toBe('/calc/flooring');
    expect(guideFor(post('a', ['tile']), siseN).href).toBe('/calc/tile');
  });
  it('샷시·시스템 에어컨 글은 공개된 실제 견적 비교 페이지, 나머지는 홈 계산기', () => {
    const w = guideFor(post('window-replacement-cost', [], '샷시 교체 비용'), siseN);
    expect(w.href).toBe('/sise/window');
    expect(w.line).toMatch(/^샷시 실제 견적서 [\d,]+건$/);
    expect(guideFor(post('toilet-replacement-cost', [], '변기 교체'), siseN).href).toBe('/#calc');
    // 공개 안 된 페이지면 홈 계산기로
    expect(guideFor(post('window-x', [], '샷시'), () => null).href).toBe('/#calc');
  });
  it('이미 다음 걸음 설정이 있는 글·대상 밖 글은 상자를 안 놓는다', () => {
    expect(guidePlacements(post('banself-interior-construction-order'), false, siseN)).toEqual([]);
    expect(guidePlacements(post('not-in-list'), false, siseN)).toEqual([]);
    expect(guidePlacements(post(GUIDE_SLUGS[0]), true, siseN)[0].at).toEqual({ guide: 2 });
  });
  it('화면 금지 낱말이 없다', () => {
    const bad = /도토리스튜디오|셀인|독점|정확한 견적|업계 최대|실거래가|고급|일반형|프리미엄|보급형/;
    for (const s of GUIDE_SLUGS) expect(guideFor(post(s, [], s), siseN).line).not.toMatch(bad);
  });
});

describe('길잡이 상자 자리(findGuideSpot)', () => {
  const T = '<div class="blog-table-wrap"><table><tr><td>1</td></tr></table></div>';
  it('소제목 n개 뒤 첫 표가 끝나고 처음 나오는 소제목 앞', () => {
    const html = `<p>a</p>${T}<h2>1</h2><p>b</p>${T}<p>c</p><h3>x</h3><h2>2</h2>`;
    const k = findGuideSpot(html, 1);
    expect(html.slice(k).startsWith('<h3>x</h3>')).toBe(true);
    const k2 = findGuideSpot(html, 2);
    expect(k2).toBe(-1); // 둘째 소제목 뒤엔 표가 없다
  });
  it('스포일러 상자 안 소제목은 건너뛴다', () => {
    const html = `<h2>1</h2><div class="blog-spoiler">${T}<h3>in</h3></div><label>x</label></div><p>c</p><h2>2</h2>`;
    const k = findGuideSpot(html, 1);
    expect(html.slice(k).startsWith('<h2>2</h2>')).toBe(true);
  });
  it('바로 앞이 본문 중간 관련 글 상자면 그 상자 앞', () => {
    const html = `<h2>1</h2>${T}<p>c</p><aside class="blog-inline-related"><a>r</a></aside><h2>2</h2>`;
    const k = findGuideSpot(html, 1);
    expect(html.slice(k).startsWith('<aside class="blog-inline-related">')).toBe(true);
  });
  it('자리 표시를 심고 나눈다(내려받기 단추와 헷갈리지 않음)', () => {
    const html = `<h2>1</h2>${T}<p class="blog-dl"><a>d</a></p><h2>2</h2>`;
    const pl = [{ at: { guide: 1 }, part: { kind: 'guide' as const, guide: guideFor(post('a', ['tile']), siseN) } }];
    const marked = markSlots(html, pl);
    expect(marked).toContain(`${slotMark(0)}<h2>2</h2>`);
    const pieces = splitSlots(marked, pl);
    expect(pieces.some((p) => 'slot' in p && p.dl === undefined)).toBe(true);
  });
});

// ── 비용 글·하자 글로 넓히기(2026-12-25) ──
import {
  COST_RULES,
  DEFECT_ASK_PART,
  findSpot,
  topicGroupOf,
  topicPlacements,
  topicRulesOf,
} from './blog-next-steps';
import { getAllPostMeta, getPost } from './blog';

const titleOf = (slug: string) => {
  const raw = fs.readFileSync(path.join(BLOG, `${slug}.md`), 'utf8');
  return String(matter(raw).data.title ?? slug);
};
const real = (slug: string) => ({ slug, title: titleOf(slug), tags: [], calculator: [] });

describe('비용 글·하자 글 규칙(실제 글 제목)', () => {
  const cases: [string, string[]][] = [
    ['bathroom-remodel-cost', ['bath_sise']],
    ['dry-vs-wet-bathroom-remodel-cost', ['bath_sise']],
    ['double-window-vs-system-window', ['window_sise']],
    ['partial-window-replacement-cost', ['window_sise']],
    ['system-aircon-cost', ['aircon_sise']],
    ['budget-4000-interior', ['budget']],
    ['interior-budget-allocation-strategy', ['budget']],
    ['partial-interior-cost', ['budget']],
    ['reading-estimates', ['report']],
    ['interior-additional-cost', ['report']],
    ['real-estimate-electrical-2026-09-w3', ['report']],
    ['apartment-interior-cost-2026', ['full_sise']],
    ['59-type-interior-cost', ['full_sise']],
    ['price-per-pyeong-by-size', ['full_sise']],
    ['wallpaper-defect-repair-cost', ['defect_ask']],
    ['tile-defect-hollow-efflorescence-causes-cost', ['defect_ask']],
    ['interior-defect-as-guide', ['defect_ask', 'defect_path']],
    ['final-inspection-checklist', ['defect_ask', 'defect_path']],
    ['interior-payment-process-guide', ['defect_path']],
    ['movein-schedule-delay-buffer-cost', ['defect_path']],
  ];
  for (const [slug, ids] of cases) it(slug, () => expect(topicRulesOf(real(slug))).toEqual(ids));

  it('맞는 다음 걸음이 없는 글에는 안 붙는다', () => {
    for (const slug of [
      'toilet-clog-repair-vs-replacement-cost', // 소액 단일 수리
      'custom-vs-readymade-curtain-cost', // 커튼 — 견적서 비교와 무관
      'roman-blind-vs-roller-blind-cost',
      'front-door-gasket',
      'tenant-wallpaper-jangpan-negotiation-tips', // 임대차 분쟁(공사 하자 아님)
      'leak-responsibility-guide',
      'interior-consulting-when-you-need-it', // 컨설팅 기둥 글(배너와 겹침)
      'interior-consulting-cost-what-you-get',
      'carpentry-cost',
      'paint-vs-wallpaper-cost', // 제목의 "하자"가 증상이 아님
      'winter-window-insulation-film-cost',
      'heating-bill-saving-cost',
    ]) expect(topicRulesOf(real(slug)), slug).toEqual([]);
  });
  it('이미 다음 걸음·길잡이 상자가 있는 글은 건너뛴다', () => {
    for (const slug of ['banself-interior-construction-order', 'interior-estimate-baseline', ...GUIDE_SLUGS])
      expect(topicRulesOf(real(slug)), slug).toEqual([]);
  });
  it('비용 글은 본문 안 다음 걸음 하나(하자 판별 글이면 하자 물어보기가 먼저)', () => {
    for (const p of getAllPostMeta()) {
      const ids = topicRulesOf(p);
      const inBody = ids.filter((id) => id !== 'defect_path');
      expect(inBody.length, p.slug).toBeLessThanOrEqual(1);
    }
  });
  it('글 갈래(제목)', () => {
    expect(topicGroupOf('도배 하자 보수 비용')).toBe('defect');
    expect(topicGroupOf('욕실 리모델링 비용')).toBe('cost');
    expect(topicGroupOf('줄눈 색상 추천')).toBeNull();
  });
});

describe('비용 글·하자 글 부품', () => {
  it('견적 비교는 공개된 페이지만, 한 줄 글자는 길잡이 상자와 같다', () => {
    const w = topicPlacements(real('double-window-vs-system-window'), false, siseN);
    expect(w).toHaveLength(1);
    expect(w[0].at).toEqual({ spot: 1 });
    const g = w[0].part.kind === 'guide' ? w[0].part.guide : null;
    expect(g?.href).toBe('/sise/window');
    expect(g?.line).toMatch(/^샷시 실제 견적서 [\d,]+건$/);
    expect(topicPlacements(real('double-window-vs-system-window'), false, () => null)).toEqual([]);
    const b = topicPlacements(real('bathroom-remodel-cost'), true, siseN);
    expect(b[0]).toEqual({ at: { spot: 2 }, part: { kind: 'sise', slugs: ['bathroom-30py', 'bathroom-20py'] } });
  });
  it('하자 글: 본문 하자 사진 물어보기 + 글 끝 잔금·하자 길잡이', () => {
    const pl = topicPlacements(real('interior-defect-as-guide'), true, siseN);
    expect(pl.map((p) => p.part)).toEqual([DEFECT_ASK_PART, { kind: 'path', path: 'defect' }]);
    expect(pl[1].at).toBe('end');
  });
  it('규칙이 쓰는 실제 견적 비교 페이지가 모두 공개돼 있다', () => {
    const pub = publishedPages().map((p) => p.slug);
    for (const r of COST_RULES) {
      if (r.next.kind === 'sise_row') expect(pub).toContain(r.next.slug);
      if (r.next.kind === 'sise_cards') for (const s of r.next.slugs) expect(pub).toContain(s);
    }
  });
  it('잔금·하자 길잡이 걸음은 4개이고 하자보수 글로 끝난다', () => {
    expect(NEXT_PATHS.defect.steps).toHaveLength(4);
    expect(NEXT_PATHS.defect.steps.at(-1)?.href).toBe('/blog/interior-defect-as-guide');
  });
  it('화면 글자에 금지 낱말이 없다', () => {
    const bad = /도토리스튜디오|셀인|독점|정확한 견적|업계 최대|실거래가|고급|일반형|프리미엄|보급형|참고용|책임지지/;
    const texts = [
      DEFECT_ASK_PART.kind === 'ask' ? DEFECT_ASK_PART.label ?? '' : '',
      NEXT_PATHS.defect.title,
      ...NEXT_PATHS.defect.steps.map((s) => s.label),
      '견적서 올려서 공정별 비교',
      ...COST_RULES.flatMap((r) => (r.next.kind === 'sise_row' ? [r.next.label] : [])),
    ];
    for (const t of texts) expect(t).not.toMatch(bad);
  });
});

describe('자리(findSpot) — 표가 없으면 소제목 단락 끝', () => {
  const T = '<div class="blog-table-wrap"><table><tr><td>1</td></tr></table></div>';
  it('표가 있으면 길잡이 상자 자리와 같다', () => {
    const html = `<h2>1</h2><p>b</p>${T}<p>c</p><h2>2</h2><h2>3</h2>`;
    expect(findSpot(html, 1)).toBe(findGuideSpot(html, 1));
  });
  it('표가 없으면 n+2번째 소제목 바로 앞(스포일러 안 소제목은 안 센다)', () => {
    const html = `<p>a</p><h2>1</h2><p>b</p><div class="blog-spoiler"><h2>s</h2></div><label>x</label></div><h2>2</h2><p>c</p><h2>3</h2><p>d</p>`;
    expect(html.slice(findSpot(html, 1)).startsWith('<h2>3</h2>')).toBe(true);
    expect(findSpot(html, 2)).toBe(-1);
  });
});

describe('규칙이 붙는 실제 글마다 본문 자리를 찾는다(조용히 빠지는 글 없음)', () => {
  it('전체 글', async () => {
    const missing: string[] = [];
    for (const meta of getAllPostMeta()) {
      const p = await getPost(meta.slug);
      if (!p) continue;
      for (const nearBanner of [false, true]) {
        const pl = topicPlacements(p, nearBanner, siseN);
        const marked = markSlots(p.html, pl);
        pl.forEach((x, i) => {
          if (x.at !== 'end' && !marked.includes(slotMark(i))) missing.push(`${p.slug}${nearBanner ? '(배너)' : ''}`);
        });
      }
    }
    expect(missing).toEqual([]);
  }, 120_000);
});

// ── 물어보기는 글 하나에 한 번(2026-12-26) ──
import { bodyHasAsk, nextStepsOf } from './blog-next-steps';

describe('본문 안 물어보기가 있는 글은 글 끝 물어보기 카드를 뺀다', () => {
  const ask = [{ at: '<!--x-->', part: { kind: 'ask' as const } }];
  it('본문에 놓였을 때만 true, 자리를 못 찾으면 false(글 끝 카드가 남는다)', () => {
    expect(bodyHasAsk(markSlots('<p>a</p><!--x-->', ask), ask)).toBe(true);
    expect(bodyHasAsk(markSlots('<p>a</p>', ask), ask)).toBe(false);
    const budget = [{ at: '<!--x-->', part: { kind: 'budget' as const } }];
    expect(bodyHasAsk(markSlots('<p>a</p><!--x-->', budget), budget)).toBe(false);
    expect(bodyHasAsk('<p>a</p>', [])).toBe(false);
  });
  it('실제 글: 물어보기 설정이 있는 글과 카드가 빠지는 글이 똑같다', async () => {
    const planned: string[] = [];
    const removed: string[] = [];
    for (const meta of getAllPostMeta()) {
      const p = await getPost(meta.slug);
      if (!p) continue;
      const pl = [...nextStepsOf(p.slug), ...guidePlacements(p, false, siseN), ...topicPlacements(p, false, siseN)];
      if (pl.some((x) => x.part.kind === 'ask')) planned.push(p.slug);
      if (bodyHasAsk(markSlots(p.html, pl), pl)) removed.push(p.slug);
    }
    expect(removed).toEqual(planned);
    for (const s of ['interior-defect-as-guide', 'banself-interior-construction-order', 'banself-finding-tradespeople']) expect(removed).toContain(s);
    // 본문 물어보기가 없는 글은 카드가 그대로
    for (const s of ['banself-payment-by-trade', 'toilet-replacement-cost', 'bathroom-remodel-cost']) expect(removed).not.toContain(s);
  }, 120_000);
});
