# -*- coding: utf-8 -*-
"""
홈 견적 계산기 단가표(v2) 생성기 — 실제 견적서 판독 자료 → 단가표 후보 파일

[하는 일]
  1) 견적 판독 자료(읽기 전용)를 읽어 묶음(공정)마다 기본 금액식·선택지 값·수량 규칙·포함/선택 항목 금액을 계산한다.
  2) 모든 값에 출처를 붙인다.
       real  = 실제 견적 N건 중앙값
       fit   = 공정 합계에 맞춤(실제 견적 N건으로 맞춘 금액식, 또는 합계에서 다른 항목을 뺀 나머지)
       ratio = 실제 견적에서 선택지 낱말이 명시된 묶음끼리의 중앙값 비율
       kept  = 기존 단가 유지(근거 부족)
     건수가 30건 미만이면 thin(건수 적음) 표시를 한다. 10건 미만이면 기존 단가를 유지한다.
  3) 후보 파일(out/pricebook.candidate.json)과 사람이 읽는 표(out/report.md)를 쓴다.

[쓰는 법]
  python scripts/calc-pricebook/build_pricebook.py --data <견적 판독 자료의 data 폴더>
  → out/ 폴더의 report.md 를 사람이 확인한다.
  python scripts/calc-pricebook/build_pricebook.py --data <...> --apply
  → 확인이 끝났을 때만. 후보를 src/data/calc-v2/pricebook.json 으로 복사한다.

[주의] 여기서 숫자를 지어내지 않는다. 낱말 규칙·묶음 이름·선택지 이름만 이 파일에서 정한다.
작성: 2026년 12월 22일
"""
import argparse
import datetime
import json
import os
import re
import shutil
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from estimates_lib import load, is_clean, q, med, theil, hits, text  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(HERE, 'out')

MIN_REAL = 30   # 이 건수 이상이면 실제 견적 중앙값을 그대로 쓴다
MIN_THIN = 10   # 10~29건이면 쓰되 "건수 적음" 표시, 10건 미만이면 기존 단가 유지
MAN = 10000


def r_man(v, step=1):
    """원 → 만원 단위로 반올림한 원"""
    return int(round(v / (MAN * step)) * MAN * step)


def r_k(v):
    """원 → 천원 단위 반올림(평당 단가용)"""
    return int(round(v / 1000) * 1000)


def src_real(n, note):
    return dict(kind='real', n=n, thin=n < MIN_REAL, note=note)


def src(kind, n, note):
    return dict(kind=kind, n=n, thin=(n is not None and n < MIN_REAL), note=note)


def build(E):
    """견적 목록 → (단가표, 사람이 읽는 표 줄 목록). 견적을 나눠서 검증할 때는 일부 견적만 넣어 부른다(validate.py)"""
    FULL = [e for e in E if e['full']]
    FP = [e for e in FULL if e['py'] and 15 <= e['py'] <= 60]
    CLEAN = [e for e in E if is_clean(e)]
    L = []  # 사람이 읽는 표

    def line(*c):
        L.append('| ' + ' | '.join(str(x) for x in c) + ' |')

    def head(*c):
        line(*c)
        line(*['---'] * len(c))

    # ── 도우미: 품목(낱말 규칙) 한 개의 등장 비율·금액 ──
    def item(inc, exc=None, procs=None, base_group=None, sample=None, per_py=False):
        """base_group: 등장 비율의 분모(그 공정 줄이 있는 올수리 견적). 돌려주는 값: dict(n, rate, med, p25, p75)"""
        den = [e for e in (sample or FULL) if (base_group is None or e['g'].get(base_group, 0) > 0)]
        vals = []
        cnt = 0
        for e in den:
            h = hits(e, inc, exc, procs)
            if not h:
                continue
            cnt += 1
            a = sum((i['amt'] or 0) for i in h) * e['f']
            if a > 0 and (not per_py or e['py']):
                vals.append(a / e['py'] if per_py else a)
        return dict(n=len(vals), den=len(den), rate=round(cnt / len(den) * 100) if den else 0,
                    med=med(vals), p25=q(vals, .25), p75=q(vals, .75), pat=(inc, exc, procs))

    def cue_groups(group, procs, rules, sample, per_py=False):
        """선택지 낱말이 명시된 견적끼리 공정 금액 중앙값. rules = [(id, fn(text))] — 서로 겹치지 않게 앞에서부터 배정"""
        out = {}
        for e in sample:
            if e['g'][group] <= 0:
                continue
            t = text(e, procs)
            for cid, fn in rules:
                if fn(t):
                    out.setdefault(cid, []).append(e['g'][group] / (e['py'] if per_py else 1))
                    break
        return {k: dict(n=len(v), med=med(v), p25=q(v, .25), p75=q(v, .75)) for k, v in out.items()}

    def has(p):
        return lambda t: bool(re.search(p, t, re.I))

    # ════════════ 공정 합계 금액식(통과 묶음) ════════════
    def xs(group, sample=CLEAN):
        return [(e['py'], e['g'][group]) for e in sample if e['g'][group] > 0]

    fit = {}
    for k in ('woodwork', 'wallpaper', 'painting'):
        d = xs(k)
        a, b = theil([x[0] for x in d], [x[1] for x in d])
        fit[k] = dict(fixed=r_man(a), perPyeong=r_k(b), n=len(d))
    for k in ('bathroom', 'furniture'):
        d = xs(k)
        fit[k] = dict(fixed=0, perPyeong=r_k(med([a / p for p, a in d])), n=len(d))
    d = xs('electrical')
    fit['electrical'] = dict(fixed=r_man(med([a for _, a in d])), perPyeong=0, n=len(d))
    d = xs('plumbing')
    fit['plumbing'] = dict(fixed=r_man(med([a for _, a in d])), perPyeong=0, n=len(d))

    # ════════════ 묶음별 계산 ════════════
    groups = []
    REMOVED = []  # 예전 옵션 가운데 뺀 것(새분류표에 적는다)

    def amount(fixed=0, per=0):
        return dict(fixed=int(fixed), perPyeong=int(per))

    UNVERIFIED = []  # 줄은 자주 나오지만 공정 합계를 올리지 않는 항목(기본 금액에 이미 들어 있다고 보고 따로 두지 않는다)
    VERIFY_MIN = 0.5  # 합계 차이가 줄 금액 중앙값의 절반 이상일 때만 켜고 끄는 항목으로 남긴다

    def increment(real, st, sample=None):
        """그 항목 줄이 있는 견적과 없는 견적의 공정 합계 차이(평형을 맞춘 뒤 가운데 값끼리). 돌려줌: (있는 건수, 없는 건수, 차이)"""
        inc, exc, procs = st['pat']
        rows = [(e['py'], e['g'][real], bool(hits(e, inc, exc, procs))) for e in (sample or FP) if e['g'][real] > 0]
        yes = [r for r in rows if r[2]]
        no = [r for r in rows if not r[2]]
        if len(yes) < MIN_THIN or len(no) < MIN_THIN:
            return len(yes), len(no), None
        a, b = theil([r[0] for r in rows], [r[1] for r in rows])
        return len(yes), len(no), med([v - (a + b * p) for p, v, _ in yes]) - med([v - (a + b * p) for p, v, _ in no])

    def extra(eid, label, st, included, source_note, per_py=False, kept=None, verify=None, verify_sample=None, group_label=''):
        """포함/선택 항목 한 줄. st = item() 결과. 10건 미만이면 kept(기존 단가)로 대체.
        verify = 견적서 공정 이름을 주면, 그 항목이 있는 견적과 없는 견적의 공정 합계 차이를 확인해
        차이가 줄 금액 중앙값의 절반에 못 미치면 항목을 두지 않는다(기본 금액에 이미 들어 있는 것으로 봄)."""
        if st['n'] >= MIN_THIN:
            amt = amount(0, r_k(st['med'])) if per_py else amount(r_man(st['med']))
            s = src_real(st['n'], source_note)
        elif kept is not None:
            amt = amount(kept)
            s = src('kept', st['n'], '기존 단가 유지(실제 견적 %d건뿐)' % st['n'])
        else:
            return None
        if verify and s['kind'] == 'real':
            n1, n0, diff = increment(verify, st, verify_sample)
            if diff is not None:
                ratio = diff / st['med']
                if ratio < VERIFY_MIN:
                    UNVERIFIED.append(dict(group=group_label, label=label, rate=st['rate'], lineMedian=r_man(st['med']), n=st['n'], withN=n1, withoutN=n0, diff=r_man(diff)))
                    return None
                s['note'] += ' · 합계 차이로 확인(있는 견적 %d건과 없는 견적 %d건의 공정 합계 차이 %d만)' % (n1, n0, round(diff / MAN))
            else:
                s['note'] += ' · 합계 차이는 건수가 적어 확인 못 함'
        return dict(id=eid, label=label, amount=amt, included=included, rate=st['rate'], source=s)

    # ── 1. 철거 ── 기존 단가 유지(공정 합계로 보정해도 나아지지 않았음)
    dm = [e['g']['demolition'] / e['py'] for e in FP if e['g']['demolition'] > 0]
    waste = item(r'폐기물|잔재|반출', None, None, 'demolition')
    groups.append(dict(
        id='demolition', label='철거', icon='demo', adGroup='철거', defaultOn=dict(under10=False, ten20=True, over20=True),
        base=None,
        choice=dict(label='철거 범위', gradeLinked=False, default='full', byGrade=None, options=[
            dict(id='partial', label='욕실·주방 위주', hint='욕실·싱크대·가구', amount=amount(500000, 30000),
                 source=src('kept', None, '기존 단가 유지(평당 3만 + 폐기물 50만)')),
            dict(id='full', label='집 전체', hint='바닥·천장·몰딩 포함', amount=amount(1000000, 65000),
                 source=src('kept', len(dm), '기존 단가 유지(평당 6.5만 + 폐기물 100만). 실제 %d건 평당 중앙 %.1f만, 폐기물 줄 %d건 중앙 %d만' % (len(dm), med(dm) / MAN, waste['n'], waste['med'] / MAN))),
        ]),
        qty=[], extras=[], n=len(dm)))

    # ── 2. 창호(샷시) ── 전체 교체로 보이는 견적(평당 20만원 이상)에서 브랜드 낱말별 평당 중앙값
    wfull = [e for e in FP if e['g']['window'] / e['py'] >= 20e4]
    cw = cue_groups('window', ['window'], [
        ('premium', has(r'LX|LG|지인|하우시스|뷰프레임')),
        ('standard', has(r'KCC|홈씨씨|영림|한화|휴그린|현대|금호|이건|윈체')),
    ], wfull, per_py=True)
    turning = item(r'터닝', None, None, None, sample=[e for e in FULL if e['g']['window'] > 0 or e['g']['woodwork'] > 0])
    screen = item(r'방충', None, None, 'window')
    groups.append(dict(
        id='window', label='창호(샷시)', icon='window', adGroup='창호', defaultOn=dict(under10=False, ten20=True, over20=True),
        base=None,
        choice=dict(label='창호 등급', gradeLinked=True, default='standard', byGrade=dict(basic='standard', mid='standard', premium='premium'), options=[
            dict(id='standard', label='일반형', hint='KCC·영림 등', amount=amount(0, r_k(cw['standard']['med'])),
                 source=src_real(cw['standard']['n'], '전체 교체로 보이는 견적 중 해당 브랜드 낱말이 있는 견적의 평당 중앙값')),
            dict(id='premium', label='고급형', hint='LX 등', amount=amount(0, r_k(cw['premium']['med'])),
                 source=src_real(cw['premium']['n'], '전체 교체로 보이는 견적 중 해당 브랜드 낱말이 있는 견적의 평당 중앙값')),
        ]),
        qty=[],
        extras=[x for x in [extra('turning', '발코니 출입문(터닝도어)', turning, False, '터닝도어 줄 금액 중앙값', kept=700000, verify='window', verify_sample=wfull, group_label='창호(샷시)')] if x],
        n=len(wfull)))
    REMOVED += [('창호', 'KCC 이맥스클립(평당 30만)', '뺌 — 고급형보다 싼 최고급 옵션(값이 거꾸로)'), ('창호 추가 시공', '창호 철거비 35만', '창호 금액에 포함(따로 적힌 견적 15%)'),
                ('창호 추가 시공', '사다리차 20만', '마감·청소의 "사다리차·양중"으로 옮김'), ('창호 추가 시공', '방범창 25만', '뺌 — 실제 견적에 거의 없음'),
                ('창호', '방충망', '넣지 않음 — 따로 적힌 견적 %d%%(%d건)' % (screen['rate'], screen['n']))]

    # ── 3. 발코니 확장 ── 항목 합(곳별)
    ex_l = item(r'거실', None, ['expansion'], 'expansion')
    ex_r = item(r'방|침실', r'주방', ['expansion'], 'expansion')
    ex_k = item(r'주방', None, ['expansion'], 'expansion')
    ex_ins = item(r'단열|이보드|아이소핑크', None, ['woodwork', 'expansion'], 'expansion')
    groups.append(dict(
        id='expansion', label='발코니 확장', icon='expand', adGroup='확장·설비', defaultOn=dict(under10=False, ten20=False, over20=False),
        base=None, choice=None, qty=[],
        extras=[x for x in [
            extra('living', '거실 확장', ex_l, True, '확장 줄에 "거실"이 적힌 견적의 금액 중앙값', kept=2000000),
            extra('room', '방 확장', ex_r, False, '확장 줄에 방이 적힌 견적의 금액 중앙값', kept=1000000),
            extra('kitchen', '주방 확장', ex_k, False, '확장 줄에 "주방"이 적힌 견적의 금액 중앙값', kept=2500000),
        ] if x], n=ex_l['den']))
    REMOVED += [('확장공사', '확장 행위허가 + 동의서 60만', '마감·청소의 "동의서·허가 대행"으로 합침'), ('확장공사', '외벽 e보드 단열 30만', '뺌 — 확장 견적의 %d%%에 단열 줄이 있고 대부분 목공·확장 금액에 이미 들어 있음' % ex_ins['rate'])]

    # ── 4. 배관·설비 ──
    gas = item(r'가스', None, None, None)
    dist = item(r'분배기', None, None, 'plumbing')
    groups.append(dict(
        id='plumbing', label='배관·설비', icon='pipe', adGroup='확장·설비', defaultOn=dict(under10=False, ten20=True, over20=True),
        base=amount(fit['plumbing']['fixed']), baseSource=src('fit', fit['plumbing']['n'], '설비 줄이 있는 견적의 설비 합계 중앙값(수도·배수 이설, 방수 일부 포함)'),
        choice=None, qty=[],
        extras=[x for x in [
            extra('gas', '가스 배관 철거·이동', gas, False, '가스 줄 금액 중앙값', kept=None, verify='plumbing', group_label='배관·설비'),
            extra('distributor', '분배기 교체', dist, False, '분배기 줄 금액 중앙값', kept=4300000, verify='plumbing', group_label='배관·설비'),
        ] if x], n=fit['plumbing']['n']))
    REMOVED += [('설비공사', '욕실 기초설비 30만/실 · 조적(젠다이) 30만/개소', '설비 합계 중앙값 한 줄로 합침(젠다이는 욕실의 선택 항목)')]

    # ── 5. 전기·조명 ── 조명 방식은 낱말이 명시된 견적끼리 비교(겹치지 않게)
    ce = cue_groups('electrical', ['electrical'], [
        ('indirect', lambda t: bool(re.search(r'다운라이트|매입등|매립등', t)) and bool(re.search(r'간접|라인조명|T5', t, re.I))),
        ('recessed', has(r'다운라이트|매입등|매립등')),
        ('surface', has(r'방등|직부등|거실등|엣지등|평판등|LED\s*등|천장등')),
    ], FP)
    dl_q = []  # 매립등 수량(견적별 합)과 단가
    dl_up = []
    for e in E:
        if not e['py']:
            continue
        h = [i for i in hits(e, r'다운라이트|매입등|매립등', r'타공') if i['qty'] and i['unit'] in ('개', 'ea', '개소', 'set', '세트') and 3 <= i['qty'] <= 120]
        if h:
            dl_q.append((e['py'], sum(i['qty'] for i in h)))
            dl_up += [i['up'] * e['f'] for i in h if i['up'] and 2000 <= i['up'] * e['f'] <= 50000]
    qa, qb = theil([x[0] for x in dl_q], [x[1] for x in dl_q])
    sw = item(r'스위치|콘센트', r'인덕션|전용|단독|에어컨|증설|신설|이설|추가', ['electrical'], 'electrical')
    el_extras = [
        ('indirect', '간접조명', item(r'간접|라인조명|T5|티5', None, None, 'electrical'), '간접조명·라인조명 줄 금액 중앙값(매립등+간접조명 견적 %d건 중앙 %d만, 매립등만 %d건 중앙 %d만)' % (ce['indirect']['n'], ce['indirect']['med'] / MAN, ce['recessed']['n'], ce['recessed']['med'] / MAN), None),
        ('induction', '인덕션 전용 배선', item(r'인덕션|전용선|단독배선|단독 배선', r'인덕션\s*(쿡탑|설치$)|하이라이트', None, 'electrical'), '인덕션·전용선 줄 금액 중앙값', 300000),
        ('fan', '실링팬', item(r'실링팬', None, None, 'electrical'), '실링팬(기기·설치) 줄 금액 중앙값', 440000),
        ('detector', '화재감지기 교체', item(r'감지기', None, None, 'electrical'), '감지기 줄 금액 중앙값', None),
        ('intercom', '인터폰·비디오폰', item(r'인터폰|비디오폰|월패드', None, None, 'electrical'), '인터폰·비디오폰 줄 금액 중앙값', None),
        ('rewire', '전체 배선 교체', item(r'배선\s*(전체|교체)|전체\s*배선|전기\s*배선|배선공사|전선\s*교체', None, ['electrical'], 'electrical'), '배선 교체 줄 금액 중앙값', None),
        ('panel', '분전함·차단기 교체', item(r'분전함|분전반|차단기|두꺼비', None, None, 'electrical'), '분전함·차단기 줄 금액 중앙값', None),
    ]
    groups.append(dict(
        id='electrical', label='전기·조명', icon='bolt', adGroup='전기·조명', defaultOn=dict(under10=True, ten20=True, over20=True),
        base=amount(fit['electrical']['fixed']), baseSource=src('fit', fit['electrical']['n'], '전기·조명 합계 중앙값(평형과 거의 무관)'),
        choice=None,
        qty=[dict(id='downlight', label='매립등', unit='개', auto=dict(fixed=round(qa, 1), perPyeong=round(qb, 2)), min=0, max=120, step=2,
                  unitPrice=r_k(med(dl_up)), inBase=True,
                  source=src_real(len(dl_q), '견적서에 적힌 매립등 개수(평형에 맞춘 직선)와 개당 값 중앙값(%d줄). 개당 값은 등기구 값' % len(dl_up)))],
        extras=[x for x in [extra('switch', '스위치·콘센트 교체', sw, True, '스위치·콘센트 줄 금액 중앙값', verify='electrical', group_label='전기·조명')] +
                [extra(i, lb, st, False, nt, kept=kp, verify='electrical', group_label='전기·조명') for i, lb, st, nt, kp in el_extras if st['rate'] >= 20] if x],
        n=fit['electrical']['n']))
    REMOVED += [('전기공사', '스위치·콘센트 브랜드 3종(진흥&나노 / 베코보노 / 르그랑)', '전기·조명 기본 금액에 포함(브랜드 선택 뺌)'),
                ('전기공사', '다운라이트 2인치 수량 · 간접조명 T5 길이(m)', '"매립등 개수"(평형에서 자동). 간접조명은 기본 금액에 포함'),
                ('조명', '방등·현관 센서등·주방 일자등 수량(각 10개)', '전기·조명 기본 금액에 포함(수량 입력 뺌)'),
                ('조명', '실링팬 설치(보강) 15만', '"실링팬" 한 줄로 합침'),
                ('전기공사', '인덕션 단독배선 30만(켜고 끄기)', '전기·조명 기본 금액에 포함')]

    # ── 6. 시스템 에어컨 ── 실내기 대수: 견적서 수량, 금액: 대수에 맞춘 직선(공통비 + 대당)
    ac = []
    for e in E:
        if e['g']['aircon'] <= 0:
            continue
        h = [i for i in hits(e, r'에어컨|실내기|천장형', r'배관|전기|철거|단내림|목공|실외기|리모컨|드레인', ['aircon'])
             if i['qty'] and i['unit'] in ('대', '개', 'ea', 'set', '세트') and 1 <= i['qty'] <= 8]
        if h:
            ac.append((sum(i['qty'] for i in h), e['g']['aircon'], e['py']))
    ac = [x for x in ac if 2 <= x[0] <= 8 and x[1] / x[0] >= 60e4]
    if len(ac) >= MIN_REAL:
        aa, ab = theil([x[0] for x in ac], [x[1] for x in ac])
        ac_base, ac_unit = max(0, r_man(aa)), r_man(ab)
        ac_src = src('fit', len(ac), '에어컨 합계를 실내기 대수에 맞춘 직선(공통비 + 대당)')
    else:
        ac_base, ac_unit = 0, 1375000
        ac_src = src('kept', len(ac), '기존 단가 유지(대당 137.5만). 대수와 합계가 같이 읽힌 견적 %d건뿐' % len(ac))
    ac_cnt = lambda lo, hi: med([c for c, _, p in ac if p and lo <= p < hi])  # noqa: E731
    duct = item(r'단내림|커튼박스', None, ['woodwork', 'aircon'], 'aircon', sample=[e for e in FULL if e['g']['aircon'] > 0])
    groups.append(dict(
        id='aircon', label='시스템 에어컨', icon='snow', adGroup='에어컨', defaultOn=dict(under10=False, ten20=False, over20=False),
        base=amount(ac_base), baseSource=ac_src, choice=None,
        qty=[dict(id='units', label='실내기', unit='대', auto=dict(steps=([dict(value=int(ac_cnt(20, 40) or 4))] if int(ac_cnt(20, 40) or 4) == int(ac_cnt(40, 60) or 5) else [dict(upTo=39, value=int(ac_cnt(20, 40) or 4)), dict(value=int(ac_cnt(40, 60) or 5))])), min=1, max=8, step=1,
                  unitPrice=ac_unit, inBase=False, source=src(ac_src['kind'], len(ac), '실내기 대수 = 견적서에 적힌 대수의 중앙값(20·30평대 %s대, 40평대 %s대)' % (ac_cnt(20, 40), ac_cnt(40, 60))))],
        extras=[x for x in [extra('ceiling', '에어컨용 천장 공사', duct, False, '단내림 줄 금액 중앙값', kept=350000)] if x],
        n=len(ac)))
    REMOVED += [('시스템 에어컨', '삼성 기본형 137.5만 / LG 기본형 160만', '브랜드 선택 뺌(브랜드별 근거 없음)'), ('시스템 에어컨', '에어컨 전기작업 50만', '뺌 — 따로 적힌 견적이 거의 없음')]

    # ── 7. 방문·목공 ── 공정 합계 직선 + 문 수·문 종류
    dq = {}
    for lo, hi, key in [(15, 30, 'a'), (30, 40, 'b'), (40, 61, 'c')]:
        v = []
        for e in E:
            if not e['py'] or not (lo <= e['py'] < hi):
                continue
            h = [i for i in hits(e, r'방문|문짝|ABS|도어', r'중문|현관|터닝|손잡이|경첩|도어락|스토퍼|철거|필름|페인트|가스켓|클로저|문틀만', ['woodwork'])
                 if i['qty'] and i['unit'] in ('조', '짝', '개', 'ea', 'set', '세트', '개소', '틀') and 1 <= i['qty'] <= 12]
            if h:
                v.append(sum(i['qty'] for i in h))
        dq[key] = (med(v), len(v))
    du = dict(frame=[], leaf=[])  # 문틀까지 / 문짝만 — 줄 이름으로 가른 한 조 값
    for e in E:
        for i in hits(e, r'방문|문짝|ABS|도어', r'중문|현관|터닝|손잡이|경첩|도어락|스토퍼|철거|필름|페인트|가스켓|클로저|문틀만|욕실', ['woodwork']):
            if not (i['qty'] and i['up'] and i['unit'] in ('조', '짝', '개', 'ea', 'set', '세트', '개소', '틀')):
                continue
            up = i['up'] * e['f']
            if 10e4 <= up <= 120e4:
                du['frame' if re.search(r'문틀|틀\s*포함|문선|세트|set|/틀|\+틀', i['name'], re.I) else 'leaf'].append(up)
    mold = item(r'몰딩|걸레받이', r'철거', ['woodwork'], 'woodwork')
    ww_extras = [
        ('ceiling', '천장 정리', item(r'천장|천정|등박스|우물|평탄화', r'몰딩|에어컨|단내림|욕실|도배', ['woodwork'], 'woodwork'), '천장(등박스 철거·평탄화) 줄 금액 중앙값', 600000),
        ('partition', '가벽·파티션', item(r'가벽|파티션|벽체|간살', r'욕실|유리', ['woodwork'], 'woodwork'), '가벽·파티션 줄 금액 중앙값', None),
        ('artwall', '아트월·TV 벽', item(r'아트월|TV|티비|템바', None, None, 'woodwork'), '아트월·TV 벽 줄 금액 중앙값', 700000),
    ]
    groups.append(dict(
        id='woodwork', label='방문·목공', icon='door', adGroup='목공', defaultOn=dict(under10=True, ten20=True, over20=True),
        base=amount(fit['woodwork']['fixed'], fit['woodwork']['perPyeong']), baseSource=src('fit', fit['woodwork']['n'], '목공 합계를 평형에 맞춘 직선(방문·몰딩·걸레받이·보수 목공 포함)'),
        choice=dict(label='방문', gradeLinked=True, default='frame', byGrade=dict(basic='leaf', mid='frame', premium='frame'), options=[
            dict(id='leaf', label='방문만 교체', hint='문짝', source=src_real(len(du['leaf']), '문틀 낱말이 없는 방문 줄의 한 조 값 중앙값')),
            dict(id='frame', label='문틀까지 교체', hint='문짝+문틀', source=src_real(len(du['frame']), '문틀·세트 낱말이 있는 방문 줄의 한 조 값 중앙값')),
        ]),
        qty=[dict(id='doors', label='문', unit='개', auto=dict(steps=[dict(upTo=29, value=int(dq['a'][0])), dict(upTo=39, value=int(dq['b'][0])), dict(value=int(dq['c'][0]))]), min=0, max=12, step=1,
                  unitPrice=dict(leaf=r_man(med(du['leaf'])), frame=r_man(med(du['frame']))), inBase=True, baseChoice='frame',
                  source=src_real(dq['a'][1] + dq['b'][1] + dq['c'][1], '견적서에 적힌 방문 수의 중앙값(20평대 %s·30평대 %s·40평대 %s, 욕실문 포함)' % (dq['a'][0], dq['b'][0], dq['c'][0])))],
        extras=[x for x in [extra('molding', '몰딩·걸레받이', mold, True, '몰딩·걸레받이 줄 금액 중앙값', verify='woodwork', group_label='방문·목공')] +
                [extra(i, lb, st, False, nt, kept=kp, verify='woodwork', group_label='방문·목공') for i, lb, st, nt, kp in ww_extras if st['rate'] >= 20] if x],
        n=fit['woodwork']['n']))
    REMOVED += [('방문 교체', '리움/보급형 25만 · ABS문+9MM문선+도무스+이지경첩 50만 · 예림 문짝+9MM합판문틀 제작 37만', '"방문만 교체 / 문틀까지 교체"로 바꿈(값은 실제 견적 한 조 중앙값)'),
                ('몰딩·걸레받이', '3종(3전 몰딩+4전 걸레받이 등, 평당)', '방문·목공 기본 금액에 포함'),
                ('아트월·TV가벽', '3종(70·150·200만)', '방문·목공 기본 금액에 포함(따로 켜고 끄지 않음)'),
                ('천장 공사', '3종(60·250·220만)', '선택 항목 "천장 정리" 한 줄로 합침')]

    # ── 8. 현관 중문 ──
    cm = cue_groups('middledoor', ['middledoor'], [
        ('sliding3', has(r'연동|초슬림|슬림')),
        ('swing', has(r'스윙|여닫이|슬라이딩|미닫이')),
    ], FP)
    groups.append(dict(
        id='middledoor', label='현관 중문', icon='gate', adGroup='목공', defaultOn=dict(under10=True, ten20=True, over20=True),
        base=None,
        choice=dict(label='여는 방식', gradeLinked=False, default='sliding3', byGrade=None, options=[
            dict(id='sliding3', label='3연동문', hint='', amount=amount(r_man(cm['sliding3']['med'])), source=src_real(cm['sliding3']['n'], '"연동" 낱말이 있는 중문 견적 금액 중앙값')),
            dict(id='swing', label='여닫이·미닫이문', hint='스윙·원슬라이딩', amount=amount(r_man(cm['swing']['med'])), source=src_real(cm['swing']['n'], '스윙·여닫이·슬라이딩 낱말이 있는 중문 견적 금액 중앙값')),
        ]), qty=[], extras=[], n=cm['sliding3']['n'] + cm['swing']['n']))
    REMOVED += [('중문', '초슬림 3연동 80만 · 원슬라이딩 3종(115·150·140만)', '"3연동문 / 여닫이·미닫이문"으로 바꿈(브랜드·프레임 선택 뺌)')]

    # ── 9·10. 욕실 / 타일 ── 견적서는 둘을 한 공정에 적으므로 합계 금액식에서 타일 항목을 떼어 낸다
    t_ent = item(r'현관', r'중문|문틀', ['bathroom'], 'bathroom')
    t_kit = item(r'주방', r'발코니|베란다', ['bathroom'], 'bathroom')
    t_ver = item(r'베란다|발코니|세탁실|다용도', None, ['bathroom'], 'bathroom')
    tile_sum = r_man(t_ent['med']) + r_man(t_kit['med']) + r_man(t_ver['med'])
    cb = cue_groups('bathroom', ['bathroom'], [
        ('import', has(r'아메리칸|스탠다드|콜러|토토|그로헤|한스그로헤|수입\s*도기|수입도기')),
        ('domestic', has(r'대림|이누스|계림|로얄|동서')),
    ], FP, per_py=True)
    ct = cue_groups('bathroom', ['bathroom'], [
        ('large', has(r'600\s*[*xX×]\s*600|600각|1200|800\s*[*xX×]|포세린|졸리')),
        ('small', has(r'300\s*[*xX×]\s*600|300\s*[*xX×]\s*300|250\s*[*xX×]|300각')),
    ], FP, per_py=True)

    def bath_n(e):
        t = text(e, ['bathroom'])
        a = bool(re.search(r'공용|거실', t))
        b = bool(re.search(r'안방|부부', t))
        return 2 if (a and b) else (1 if (a != b) else None)
    bx = [(e['py'], e['g']['bathroom'], bath_n(e)) for e in CLEAN if e['g']['bathroom'] > 0 and bath_n(e)]
    ba, bb = theil([x[0] for x in bx], [x[1] for x in bx])
    r1 = [a - (ba + bb * p) for p, a, n_ in bx if n_ == 1]
    r2 = [a - (ba + bb * p) for p, a, n_ in bx if n_ == 2]
    bath_delta = r_man(med(r2) - med(r1))
    bt_extras = [
        ('zendai', '조적 젠다이', item(r'젠다이|조적', None, None, 'bathroom'), '젠다이·조적 줄 금액 중앙값', 300000),
        ('tub', '욕조', item(r'욕조', r'철거|파티션', ['bathroom'], 'bathroom'), '욕조 줄 금액 중앙값', None),
        ('grout', '줄눈 시공', item(r'줄눈|매지|에폭시|케라폭시', None, None, 'bathroom'), '줄눈(케라폭시 등) 줄 금액 중앙값', 300000),
    ]
    bath_opts = [dict(id='standard', label='일반 사양', hint='국산 도기', factor=1.0, source=src('fit', cb['domestic']['n'], '기준 선택지(공정 합계 중앙값)'))]
    if cb.get('import', {}).get('n', 0) >= MIN_THIN and cb.get('domestic', {}).get('n', 0) >= MIN_REAL:
        bath_opts.append(dict(id='premium', label='고급 사양', hint='수입 도기 등', factor=round(cb['import']['med'] / cb['domestic']['med'], 3),
                              source=src('ratio', cb['import']['n'], '수입 도기 낱말 견적 평당 %.1f만 ÷ 국산 도기 낱말 견적 평당 %.1f만(도기 말고 타일·수전 차이도 함께 들어 있음)' % (cb['import']['med'] / MAN, cb['domestic']['med'] / MAN))))
    groups.append(dict(
        id='bathroom', label='욕실', icon='bath', adGroup='욕실', defaultOn=dict(under10=True, ten20=True, over20=True),
        base=amount(-tile_sum, fit['bathroom']['perPyeong']),
        baseSource=src('fit', fit['bathroom']['n'], '욕실·타일 합계(평당 %.1f만)에서 타일 묶음 %d만을 뺀 나머지' % (fit['bathroom']['perPyeong'] / MAN, tile_sum / MAN)),
        choice=dict(label='욕실 사양', gradeLinked=True, default='standard', byGrade=dict(basic='standard', mid='standard', premium='premium' if len(bath_opts) > 1 else 'standard'), options=bath_opts),
        qty=[dict(id='baths', label='욕실', unit='곳', auto=dict(steps=[dict(upTo=22, value=1), dict(value=2)]), min=1, max=3, step=1, unitPrice=bath_delta, inBase=True,
                  source=src('real', len(bx), '평형을 맞춘 뒤 욕실 두 곳 견적(%d건)과 한 곳 견적(%d건)의 금액 차이' % (len(r2), len(r1))) | dict(thin=len(r1) < MIN_REAL))],
        extras=[x for x in [extra(i, lb, st, False, nt, kept=kp, verify='bathroom', group_label='욕실') for i, lb, st, nt, kp in bt_extras if st['rate'] >= 20] if x],
        n=fit['bathroom']['n'], _cue_tile=ct))
    groups.append(dict(
        id='tile', label='타일', icon='tile', adGroup='타일', defaultOn=dict(under10=True, ten20=True, over20=True),
        base=None, choice=None, qty=[],
        extras=[x for x in [
            extra('entrance', '현관 타일', t_ent, True, '욕실·타일 견적에서 현관 타일 줄 금액 중앙값'),
            extra('veranda', '베란다 타일', t_ver, True, '베란다·발코니·세탁실 타일 줄 금액 중앙값'),
            extra('kitchen', '주방 벽 타일', t_kit, True, '주방 벽 타일 줄 금액 중앙값'),
        ] if x], n=t_ent['den']))
    REMOVED += [('욕실', '품목 14개(양변기·세면기·수전·악세사리·파티션·슬라이딩장·돔천장·젠다이·타일 자재·시공비·줄눈 등)를 등급별로 하나씩 선택', '"욕실 사양" 한 가지 + 욕실 수 + 선택 항목(조적 젠다이)으로 합침'),
                ('타일', '현관타일 3종 · 주방 벽타일 3종 · 베란다 타일 2종', '켜고 끄기 3줄로 합침(값은 실제 견적 줄 중앙값)')]

    # ── 11·12. 주방 / 수납가구 ── 견적서는 둘을 '가구'로 함께 적으므로 합계 금액식에서 수납가구 항목을 떼어 낸다
    f_shoe = item(r'신발장|현관장', r'철거|필름', ['furniture'], 'furniture', per_py=True)
    f_clos = item(r'붙박이|장롱', r'철거|필름', ['furniture'], 'furniture', per_py=True)
    storage_pp = r_k(f_shoe['med']) + r_k(f_clos['med'])
    ck = cue_groups('furniture', ['furniture'], [
        ('premium', has(r'세라믹|엔지니어드|칸스톤|하이막스|스톤')),
        ('standard', has(r'인조')),
    ], FP, per_py=True)
    kt_extras = [
        ('fridge', '냉장고장', item(r'냉장고장|냉장고\s*장|냉장고', r'철거', ['furniture'], 'furniture'), '냉장고장 줄 금액 중앙값', 750000),
        ('tall', '키큰장', item(r'키큰장|키큰\s*장', None, ['furniture'], 'furniture'), '키큰장 줄 금액 중앙값', 750000),
        ('island', '아일랜드·식탁', item(r'아일랜드|식탁', None, ['furniture'], 'furniture'), '아일랜드·식탁 줄 금액 중앙값', 750000),
    ]
    groups.append(dict(
        id='kitchen', label='주방', icon='kitchen', adGroup='주방', defaultOn=dict(under10=True, ten20=True, over20=True),
        base=amount(0, fit['furniture']['perPyeong'] - storage_pp),
        baseSource=src('fit', fit['furniture']['n'], '주방·가구 합계(평당 %.1f만)에서 수납가구 묶음(평당 %.1f만)을 뺀 나머지(싱크대·상판·후드 등)' % (fit['furniture']['perPyeong'] / MAN, storage_pp / MAN)),
        choice=dict(label='상판', gradeLinked=True, default='standard', byGrade=dict(basic='standard', mid='standard', premium='premium'), options=[
            dict(id='standard', label='일반 상판', hint='인조대리석', add=amount(0, 0), source=src('fit', ck['standard']['n'], '기준 선택지(공정 합계 중앙값)')),
            dict(id='premium', label='고급 상판', hint='세라믹·엔지니어드스톤', add=amount(0, r_k(ck['premium']['med'] - ck['standard']['med'])),
                 source=src('ratio', ck['premium']['n'], '고급 상판 낱말 견적 평당 %.1f만 − 인조대리석 낱말 견적 평당 %.1f만(상판 말고 가구 차이도 함께 들어 있음)' % (ck['premium']['med'] / MAN, ck['standard']['med'] / MAN))),
        ]),
        qty=[], extras=[x for x in [extra(i, lb, st, False, nt, kept=kp, verify='furniture', group_label='주방') for i, lb, st, nt, kp in kt_extras if st['rate'] >= 20] if x],
        n=fit['furniture']['n']))
    groups.append(dict(
        id='storage', label='수납가구', icon='closet', adGroup='가구', defaultOn=dict(under10=True, ten20=True, over20=True),
        base=None, choice=None, qty=[],
        extras=[x for x in [
            extra('shoe', '신발장', f_shoe, True, '신발장 줄 금액의 평당 중앙값', per_py=True),
            extra('closet', '붙박이장', f_clos, True, '붙박이장 줄 금액의 평당 중앙값', per_py=True),
        ] if x], n=f_shoe['den']))
    REMOVED += [('주방 (싱크대)', '상하부장 3종(무브랜드/PET EO/한솔)·상판 3종·싱크볼·수전·후드·쿡탑 선택, 싱크대 길이(m)', '"상판" 한 가지 선택으로 합침(주방 금액은 주방·가구 합계에서 맞춤)'),
                ('주방 추가 옵션', '홈바장', '뺌 — 따로 적힌 견적 4%'), ('가구', '붙박이장 3종(자당 13·15·18만)·크기(자)·슬라이딩 도어 변경', '"붙박이장" 켜고 끄기 한 줄(값은 실제 견적 평당 중앙값)'),
                ('가구', '신발장 3종 · 베란다 창고장', '"신발장" 한 줄. 창고장은 뺌(따로 적힌 견적 19%)')]

    # ── 13. 필름 ── 범위 낱말이 명시된 견적끼리
    cf = cue_groups('film', ['film'], [
        ('window', has(r'샷시|샤시|창호|창틀')),
        ('doors', has(r'문틀|문선|방문|도어|몰딩|가구|신발장|붙박이')),
        ('entrance', has(r'현관문|방화문|현관')),
    ], FP)
    groups.append(dict(
        id='film', label='필름', icon='film', adGroup='도장·필름', defaultOn=dict(under10=True, ten20=True, over20=True),
        base=None,
        choice=dict(label='필름 범위', gradeLinked=False, default='doors', byGrade=None, options=[
            dict(id='entrance', label='현관문만', hint='현관문·방화문', amount=amount(r_man(cf['entrance']['med'])), source=src_real(cf['entrance']['n'], '현관문·방화문 낱말만 있는 필름 견적 금액 중앙값')),
            dict(id='doors', label='방문·문틀', hint='문·문틀·가구 일부', amount=amount(r_man(cf['doors']['med'])), source=src_real(cf['doors']['n'], '문·문틀 낱말이 있고 창틀 낱말은 없는 필름 견적 금액 중앙값')),
            dict(id='window', label='창틀 포함', hint='창틀·문·가구', amount=amount(r_man(cf['window']['med'])), source=src_real(cf['window']['n'], '창틀(샷시) 낱말이 있는 필름 견적 금액 중앙값')),
        ]), qty=[], extras=[], n=sum(v['n'] for v in cf.values())))
    REMOVED += [('필름', '3종(58·170·324만, 자재 이름 묶음)', '"필름 범위" 3단으로 바꿈(값은 범위 낱말이 적힌 실제 견적 중앙값)')]

    # ── 14. 도배 ──
    cwp = cue_groups('wallpaper', ['wallpaper'], [
        ('premium', has(r'디아망|수입|프리미엄|디아만')),
        ('silk', lambda t: '실크' in t and '합지' not in t),
    ], FP, per_py=True)
    putty = item(r'퍼티|부직포|밑작업|초배', None, None, 'wallpaper')
    groups.append(dict(
        id='wallpaper', label='도배', icon='wall', adGroup='도배·바닥', defaultOn=dict(under10=True, ten20=True, over20=True),
        base=amount(fit['wallpaper']['fixed'], fit['wallpaper']['perPyeong']), baseSource=src('fit', fit['wallpaper']['n'], '도배 합계를 평형에 맞춘 직선'),
        choice=dict(label='벽지', gradeLinked=True, default='silk', byGrade=dict(basic='silk', mid='silk', premium='premium'), options=[
            dict(id='silk', label='실크벽지', hint='', factor=1.0, source=src('fit', cwp['silk']['n'], '기준 선택지(공정 합계 중앙값)')),
            dict(id='premium', label='고급 실크벽지', hint='디아망 등', factor=round(cwp['premium']['med'] / cwp['silk']['med'], 3),
                 source=src('ratio', cwp['premium']['n'], '고급 실크 낱말 견적 평당 %.1f만 ÷ 실크 낱말 견적 평당 %.1f만' % (cwp['premium']['med'] / MAN, cwp['silk']['med'] / MAN))),
        ]),
        qty=[], extras=[x for x in [extra('putty', '벽면 밑작업', putty, False, '퍼티·부직포·초배 줄 금액 중앙값', verify='wallpaper', group_label='도배')] if x and putty['rate'] >= 20],
        n=fit['wallpaper']['n']))
    REMOVED += [('도배', '합지(평당 3만)', '뺌 — 합지가 적힌 견적 13건뿐이고 평당 금액도 실크와 비슷함'), ('도배', '실크 2종(개나리/LX 베스띠)', '"실크벽지" 하나로 합침'), ('도배', '천정 도배 포함(켜고 끄기)', '도배 금액에 포함(따로 적힌 견적 13%)')]

    # ── 15. 바닥 ── 자재 낱말별 평당 중앙값
    cfl = cue_groups('flooring', ['flooring'], [
        ('tile', has(r'포세린|타일')),
        ('wood', lambda t: '마루' in t and '장판' not in t),
        ('vinyl', lambda t: '장판' in t and '마루' not in t),
    ], FP, per_py=True)
    tile_opt = (dict(amount=amount(0, r_k(cfl['tile']['med'])), source=src_real(cfl['tile']['n'], '바닥 줄에 타일·포세린 낱말이 있는 견적의 평당 중앙값(일부만 타일인 집 포함)'))
                if cfl.get('tile', {}).get('n', 0) >= MIN_THIN else dict(amount=amount(0, 200000), source=src('kept', cfl.get('tile', {}).get('n', 0), '기존 단가 유지(평당 20만, 추정값)')))
    groups.append(dict(
        id='flooring', label='바닥', icon='floor', adGroup='도배·바닥', defaultOn=dict(under10=True, ten20=True, over20=True),
        base=None,
        choice=dict(label='바닥재', gradeLinked=True, default='wood', byGrade=dict(basic='vinyl', mid='wood', premium='wood'), options=[
            dict(id='vinyl', label='장판', hint='', amount=amount(0, r_k(cfl['vinyl']['med'])), source=src_real(cfl['vinyl']['n'], '장판 낱말 견적의 평당 중앙값')),
            dict(id='wood', label='강마루', hint='', amount=amount(0, r_k(cfl['wood']['med'])), source=src_real(cfl['wood']['n'], '마루 낱말 견적의 평당 중앙값')),
            dict(id='tile', label='바닥 타일', hint='포세린', **tile_opt),
        ]), qty=[], extras=[], n=sum(v['n'] for v in cfl.values())))
    REMOVED += [('바닥', '장판 3종(2.2t/2.7t/3.2t) · 강마루 4종(브랜드별)', '"장판 / 강마루 / 바닥 타일" 3단으로 합침'), ('바닥', '기존 마루 철거 포함(평당 3.5만)', '철거 "집 전체"에 포함')]

    # ── 16. 마감·청소 ── 항목 합
    d = xs('painting')
    clean_pp = []
    for e in E:
        for i in hits(e, r'청소', r'철거|보양'):
            if i['qty'] and i['up'] and i['unit'] in ('평', 'py') and 0.5e4 <= i['up'] * e['f'] <= 4e4:
                clean_pp.append(i['up'] * e['f'])
    cl = item(r'청소', r'철거', None, None)
    protect = item(r'보양|양생', None, None, None)
    fin_sel = [
        ('permit', '동의서·허가 대행', item(r'동의서|행위허가|입주민\s*동의', None, None, None), '동의서·행위허가 줄 금액 중앙값', 150000),
        ('silicone', '실리콘 마감', item(r'실리콘|코킹', None, None, None), '실리콘·코킹 줄 금액 중앙값', 350000),
        ('ladder', '사다리차·양중', item(r'사다리|양중|곤도라|스카이', None, None, None), '사다리차·양중 줄 금액 중앙값', 250000),
        ('doorlock', '도어락 교체', item(r'도어락|디지털\s*도어', None, None, None), '도어락 줄 금액 중앙값', None),
    ]
    paint_rate = round(sum(1 for e in FULL if e['g']['painting'] > 0) / len(FULL) * 100)
    groups.append(dict(
        id='finish', label='마감·청소', icon='broom', adGroup='부대비용', defaultOn=dict(under10=True, ten20=True, over20=True),
        base=None, choice=None, qty=[],
        extras=[x for x in [
            dict(id='coating', label='베란다 벽 코팅', amount=amount(fit['painting']['fixed'], fit['painting']['perPyeong']), included=True, rate=paint_rate,
                 source=src('fit', fit['painting']['n'], '도장(탄성코트) 합계를 평형에 맞춘 직선')),
            extra('protect', '보양', protect, True, '보양 줄 금액 중앙값'),
            dict(id='cleaning', label='입주청소', amount=amount(0, r_k(med(clean_pp))), included=True, rate=cl['rate'], source=src_real(len(clean_pp), '입주청소 줄의 평당 값 중앙값(따로 적힌 견적 %d%%)' % cl['rate'])),
        ] + [extra(i, lb, st, False, nt, kept=kp) for i, lb, st, nt, kp in fin_sel if st['rate'] >= 20] if x],
        n=len(FULL)))
    REMOVED += [('도장 (탄성코트)', '3종(세라믹 1~2개소 70만 · 바이오세라믹 2개소 90만 · 5~6개소 105만)', '마감·청소의 "베란다 벽 코팅" 한 줄(평형에 맞춘 금액)'),
                ('부대비용', '엘리베이터 보양 15만 + 엘리베이터 사용료 15만', '"보양" 한 줄로 합침'), ('부대비용', '자재 양중 25만', '"사다리차·양중"으로 합침'),
                ('부대비용', '식대 20만 · 핸디작업 30만', '뺌 — 따로 적힌 견적 9% · 14%'), ('부대비용', '입주민 동의서 대행 15만', '"동의서·허가 대행"(실제 견적 중앙값)')]

    # ── 간접비(공과잡비·이윤 등): 통과 묶음에서 (공사비 + 간접비) ÷ 공사비 의 가운데 값 ──
    oh = med([(e['direct'] + e['oh']) / e['direct'] for e in CLEAN]) - 1
    oh_has = [e['oh'] / e['direct'] for e in CLEAN if e['oh'] > 0]

    # ── 별도 항목으로 적힌 비율(결과 화면 "따로 적혀 있나요" 목록) ──
    sep = []
    for label, inc, exc in [('철거 폐기물 처리', r'폐기물|잔재', None), ('보양', r'보양|양생', None), ('입주청소', r'청소', r'철거'), ('실리콘 마감', r'실리콘|코킹', None), ('가스 배관', r'가스', None), ('동의서·허가 대행', r'동의서|행위허가', None)]:
        st = item(inc, exc, None, None)
        sep.append(dict(label=label, rate=st['rate'], median=r_man(st['med']), n=st['n']))

    for g in groups:
        g.pop('_cue_tile', None)
    homes = len({e['aid'] for e in CLEAN})
    book = dict(
        meta=dict(version='2', builtAt=datetime.date.today().isoformat(), period=[min(e['date'] for e in E), max(e['date'] for e in E)],
                  counts=dict(posts=len({e['aid'] for e in E}), estimates=len(E), full=len(FULL), clean=len(CLEAN), cleanHomes=homes),
                  overheadRate=round(oh, 3), overheadNote='간접비 줄이 있는 견적 %d건(%d%%)의 가운데 값은 %.1f%%, 줄이 없으면 0으로 본 전체 가운데 값 %.1f%%' % (len(oh_has), round(len(oh_has) / len(CLEAN) * 100), med(oh_has) * 100, oh * 100),
                  rules=dict(minReal=MIN_REAL, minThin=MIN_THIN, extraRule='해당 공정 견적의 20% 이상에 따로 적힌 항목만 후보. 기본 금액이 있는 묶음은 그 항목이 있는 견적과 없는 견적의 공정 합계 차이가 줄 금액 중앙값의 절반 이상일 때만 남김'),
                  separateLines=sep),
        groups=groups, removed=[dict(old=a, option=b, to=c) for a, b, c in REMOVED], unverified=UNVERIFIED)

    # ── 사람이 읽는 표 ──
    KIND = dict(real='실제 견적 중앙값', fit='공정 합계에 맞춤', ratio='실제 견적 선택지 비율', kept='기존 단가 유지')

    def fa(a):
        if a is None:
            return '—'
        parts = []
        if a.get('fixed'):
            parts.append('%s만' % format(a['fixed'] / MAN, ',.0f'))
        if a.get('perPyeong'):
            parts.append('평당 %.1f만' % (a['perPyeong'] / MAN))
        return ' + '.join(parts) if parts else '0'

    def fs(s):
        if not s:
            return ''
        n = ('%d건' % s['n']) if s.get('n') is not None else ''
        return '%s%s%s — %s' % (KIND[s['kind']], (' ' + n) if n else '', ' (건수 적음)' if s.get('thin') and s['kind'] != 'kept' else '', s['note'])
    L.append('# 단가표 후보 — %s 생성' % book['meta']['builtAt'])
    L.append('\n자료: 글 %d건, 견적서 %d장, 올수리 %d장, 통과 묶음 %d장(%d집), %s ~ %s. 금액은 부가세 별도.\n' % (book['meta']['counts']['posts'], len(E), len(FULL), len(CLEAN), homes, *book['meta']['period']))
    L.append('공과잡비·이윤 등: 공사비의 %.1f%% (%s)\n' % (oh * 100, book['meta']['overheadNote']))
    for g in groups:
        L.append('\n## %s (`%s`)\n' % (g['label'], g['id']))
        head('구분', '이름', '값', '따로 적힌 비율', '출처')
        if g.get('base'):
            line('기본 금액', '—', fa(g['base']), '', fs(g.get('baseSource')))
        if g.get('choice'):
            for o in g['choice']['options']:
                val = fa(o['amount']) if 'amount' in o else (('기본 금액 × %.3f' % o['factor']) if 'factor' in o else ('기본 금액 + ' + fa(o['add']) if (o.get('add') and (o['add']['fixed'] or o['add']['perPyeong'])) else '기본 금액'))
                line('선택: ' + g['choice']['label'], o['label'] + (' ★' if o['id'] == g['choice']['default'] else ''), val, '', fs(o.get('source')))
        for qd in g.get('qty', []):
            au = qd['auto']
            rule = ' / '.join((('%d평 이하 %s' % (s['upTo'], s['value'])) if 'upTo' in s else ('그 위 %s' % s['value'])) for s in au['steps']) if 'steps' in au else '%.1f + %.2f × 평' % (au['fixed'], au['perPyeong'])
            up = qd['unitPrice']
            ups = ' / '.join('%s %.0f만' % (k, v / MAN) for k, v in up.items()) if isinstance(up, dict) else ('%.1f만' % (up / MAN))
            line('수량: ' + qd['label'], rule, '한 %s당 %s' % (qd['unit'], ups), '', fs(qd.get('source')))
        for x in g.get('extras', []):
            line('포함 항목' if x['included'] else '선택 항목', x['label'], fa(x['amount']), '%d%%' % x['rate'], fs(x.get('source')))
    L.append('\n## 따로 두지 않은 항목 — 줄은 자주 나오지만 공정 합계를 올리지 않음(기본 금액에 이미 들어 있다고 봄)\n')
    head('묶음', '항목', '따로 적힌 비율', '줄 금액 중앙값', '있는 견적 / 없는 견적', '공정 합계 차이')
    for u in UNVERIFIED:
        line(u['group'], u['label'], '%d%%' % u['rate'], '%d만(%d건)' % (u['lineMedian'] / MAN, u['n']), '%d건 / %d건' % (u['withN'], u['withoutN']), '%+d만' % (u['diff'] / MAN))
    L.append('\n## 예전 옵션이 어디로 갔나\n')
    head('예전 공정', '예전 옵션', '새 자리')
    for a, b, c in REMOVED:
        line(a, b, c)
    return book, L


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', required=True, help='견적 판독 자료의 data 폴더(extracted 가 들어 있는 곳)')
    ap.add_argument('--apply', action='store_true', help='후보를 src/data/calc-v2/pricebook.json 으로 복사')
    args = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    book, L = build(load(args.data))
    json.dump(book, open(os.path.join(OUT, 'pricebook.candidate.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    report = chr(10).join(L)
    open(os.path.join(OUT, 'report.md'), 'w', encoding='utf-8').write(report + chr(10))
    print(report)
    if args.apply:
        dst = os.path.join(ROOT, 'src', 'data', 'calc-v2', 'pricebook.json')
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copyfile(os.path.join(OUT, 'pricebook.candidate.json'), dst)
        print('[반영] ' + dst)


if __name__ == '__main__':
    main()
