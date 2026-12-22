# -*- coding: utf-8 -*-
"""
홈 견적 계산기 단가표(v2) 생성기 — 실제 견적서 판독 자료 → 단가표 후보 파일

[계산기의 목적] 인테리어를 처음 하는 사람에게 예산과 기준(평균 견적)을 잡아 주는 것.

[묶음 한 개의 구조]
  기본 상태 금액 = 그 공정의 실제 견적 합계를 평형에 맞춘 값(공정 중앙값)
  묶음 금액     = 기본 상태 금액(주요 선택을 바꾸면 그만큼 달라짐)
                  − 기본으로 켜진 세부 항목 중 끈 것 + 기본으로 꺼진 세부 항목 중 켠 것
  즉 "뼈대 금액 = 공정 중앙값 − 기본 켜짐 항목들의 합"이고, 세부 항목은 전부 켜고 끌 수 있다.
  세부 항목 금액 = 견적서에서 그 항목 줄 금액의 중앙값(실제 견적 N건).
  기본 켜짐 기준 = 그 공정 견적의 40% 이상에 따로 적힌 항목(DEFAULT_ON_RATE).
  뼈대가 공정 중앙값의 15%에 못 미치면 따로 적힌 비율이 낮은 항목부터 기본 꺼짐으로 돌린다(표에 적는다).

[출처 표시]
  real  = 실제 견적 N건 중앙값          fit = 공정 합계에 맞춤(실제 견적 N건)
  ratio = 선택지 낱말이 적힌 견적끼리의 중앙값 비율·차이          kept = 기존 단가 유지(근거 부족)
  30건 미만이면 thin(건수 적음), 10건 미만이면 기존 단가를 유지한다.

[쓰는 법]
  python scripts/calc-pricebook/build_pricebook.py --data <견적 판독 자료의 data 폴더>          → out/report.md 를 사람이 확인
  python scripts/calc-pricebook/build_pricebook.py --data <...> --apply                          → src/data/calc-v2/pricebook.json 에 반영

[주의] 여기서 숫자를 지어내지 않는다. 낱말 규칙·묶음 이름·선택지 이름만 이 파일에서 정한다.
       선택지 이름에는 "고급·일반형·보급형" 같은 평가 낱말을 쓰지 않고 실제 자재·제품 종류를 쓴다.
작성: 2026년 12월 22일
"""
import argparse
import datetime
import json
import os
import re
import shutil
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from estimates_lib import load, is_clean, q, med, theil, hits, text  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(HERE, 'out')

MIN_REAL = 30          # 이 건수 이상이면 실제 견적 중앙값을 그대로 쓴다
MIN_THIN = 10          # 10~29건이면 쓰되 "건수 적음" 표시, 10건 미만이면 기존 단가 유지
DEFAULT_ON_RATE = 40   # 그 공정 견적의 40% 이상에 따로 적힌 세부 항목은 기본 켜짐
MIN_SKELETON = 0.15    # 뼈대 금액이 공정 중앙값의 이 비율보다 작아지면 기본 켜짐 항목을 줄인다
MAN = 10000


def r_man(v):
    """원 → 만원 단위로 반올림한 원"""
    return int(round(v / MAN) * MAN)


def r_k(v):
    """원 → 천원 단위 반올림(평당·개당 값용)"""
    return int(round(v / 1000) * 1000)


def src(kind, n, note):
    return dict(kind=kind, n=n, thin=(n is not None and n < MIN_REAL and kind != 'kept'), note=note)


def amount(fixed=0, per=0):
    return dict(fixed=int(fixed), perPyeong=int(per))


def ev(a, py):
    return a['fixed'] + a['perPyeong'] * py


def build(E):
    """견적 목록 → (단가표, 사람이 읽는 표 줄 목록). 단가표의 _patterns 는 검증용 낱말 규칙(파일에 쓰기 전에 뗀다)"""
    FULL = [e for e in E if e['full']]
    FP = [e for e in FULL if e['py'] and 15 <= e['py'] <= 60]
    CLEAN = [e for e in E if is_clean(e)]
    L = []
    NOTES = []      # 방식을 조정한 곳(뼈대가 작아져 기본 켜짐을 줄인 곳 등)
    PATTERNS = {}   # 검증용: 묶음 id → 항목 id → (포함 낱말, 제외 낱말, 공정 제한)

    def line(*c):
        L.append('| ' + ' | '.join(str(x) for x in c) + ' |')

    def head(*c):
        line(*c)
        line(*['---'] * len(c))

    def has(p):
        return lambda t: bool(re.search(p, t, re.I))

    # ── 품목(낱말 규칙) 한 개: 따로 적힌 비율과 줄 금액 ──
    def stat(inc, exc=None, procs=None, den=None, per_py=False, sample=None):
        """den: 비율의 분모가 되는 견적을 고르는 함수(없으면 올수리 전체)"""
        base = [e for e in (sample or FULL) if (den is None or den(e))]
        vals = []
        cnt = 0
        for e in base:
            h = hits(e, inc, exc, procs)
            if not h:
                continue
            cnt += 1
            a = sum((i['amt'] or 0) for i in h) * e['f']
            if a > 0 and (not per_py or e['py']):
                vals.append(a / e['py'] if per_py else a)
        return dict(n=len(vals), den=len(base), rate=round(cnt / len(base) * 100) if base else 0,
                    med=med(vals), p25=q(vals, .25), p75=q(vals, .75), pat=(inc, exc, procs))

    def cue(group, procs, rules, sample, per_py=False):
        """선택지 낱말이 명시된 견적끼리 공정 금액 중앙값(앞 규칙부터 배정, 겹치지 않음)"""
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

    def item(gid, iid, label, st, note, per_py=False, kept=None, hint=None, force=None, qty=None, extra=None):
        """세부 항목 한 줄. st = stat() 결과. force = True/False 로 기본 켜짐을 정해 둘 수 있다(이유는 note 에)"""
        if st['n'] >= MIN_THIN:
            amt = amount(0, r_k(st['med'])) if per_py else amount(r_man(st['med']))
            s = src('real', st['n'], note)
        elif kept is not None:
            amt = amount(kept)
            s = src('kept', st['n'], '기존 단가 유지(실제 견적 %d건뿐)' % st['n'])
        else:
            return None
        PATTERNS.setdefault(gid, {})[iid] = st['pat']
        d = dict(id=iid, label=label, amount=amt, defaultOn=(st['rate'] >= DEFAULT_ON_RATE) if force is None else force, rate=st['rate'],
                 p25=r_man(st['p25'] * (34 if per_py else 1)) if st['n'] else None, p75=r_man(st['p75'] * (34 if per_py else 1)) if st['n'] else None, source=s)
        if hint:
            d['hint'] = hint
        if qty:
            d['qty'] = qty
        if extra:
            d.update(extra)
        return d

    def settle(gid, label, total, items, qty_default=None):
        """뼈대 금액이 너무 작으면(공정 중앙값의 15% 미만) 따로 적힌 비율이 낮은 기본 켜짐 항목부터 기본 꺼짐으로 돌린다"""
        items = [x for x in items if x]
        if total is None:
            return items

        def on_sum(py):
            s = 0
            for x in items:
                if x['defaultOn']:
                    s += (qty_default(x, py) if (qty_default and x.get('qty')) else 1) * ev(x['amount'], py) if x.get('qty') else ev(x['amount'], py)
            return s
        while True:
            worst = min((ev(total, py) - on_sum(py)) / ev(total, py) for py in (24, 34, 45))
            if worst >= MIN_SKELETON:
                break
            cand = [x for x in items if x['defaultOn'] and not x.get('locked')]
            if not cand:
                break
            x = min(cand, key=lambda z: z['rate'])
            x['defaultOn'] = False
            NOTES.append('%s: "%s"(따로 적힌 비율 %d%%)을 기본 꺼짐으로 돌림 — 켜 두면 뼈대 금액이 공정 중앙값의 %d%% 밑으로 내려감' % (label, x['label'], x['rate'], MIN_SKELETON * 100))
        return items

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
    for k in ('electrical', 'plumbing'):
        d = xs(k)
        fit[k] = dict(fixed=r_man(med([a for _, a in d])), perPyeong=0, n=len(d))

    groups = []
    REMOVED = []
    G = lambda k: (lambda e: e['g'][k] > 0)  # noqa: E731 — 그 공정 줄이 있는 견적

    # ── 1. 철거 ── 기존 단가 유지(공정 합계로 보정해도 나아지지 않았음). 집 전체 철거에는 바닥 마감재(마루·장판) 철거가 들어 있다
    dm = [e['g']['demolition'] / e['py'] for e in FP if e['g']['demolition'] > 0]
    waste = stat(r'폐기물|잔재|반출', den=G('demolition'))
    floor_demo = stat(r'마루|샌딩|바닥재\s*철거|장판\s*철거', r'타일', ['demolition'], den=G('demolition'))
    groups.append(dict(
        id='demolition', label='철거', icon='demo', adGroup='철거', defaultOn=dict(under10=False, ten20=True, over20=True), total=None,
        choice=dict(label='철거 범위', default='full', options=[
            dict(id='partial', label='욕실·주방 위주', hint='욕실·싱크대·가구', amount=amount(500000, 30000), source=src('kept', None, '기존 단가 유지(평당 3만 + 폐기물 50만)')),
            dict(id='full', label='집 전체', hint='바닥 마감재·천장·몰딩 포함', amount=amount(1000000, 65000),
                 source=src('kept', len(dm), '기존 단가 유지(평당 6.5만 + 폐기물 100만). 실제 %d건 평당 중앙 %.1f만, 폐기물 줄 %d건 중앙 %d만, 마루 철거·샌딩 줄 %d건(%d%%) 중앙 %d만은 이 안에 든 것으로 봄'
                            % (len(dm), med(dm) / MAN, waste['n'], waste['med'] / MAN, floor_demo['n'], floor_demo['rate'], floor_demo['med'] / MAN))),
        ]), qty=[], extras=[], n=len(dm)))

    # ── 2. 창호(샷시) ── 전체 교체로 보이는 견적(평당 20만원 이상)에서 브랜드 낱말별 평당 중앙값. 터닝도어 줄은 목공으로 옮겨 센다
    wfull = [e for e in FP if e['g']['window'] / e['py'] >= 20e4]
    cw = cue('window', ['window'], [('lx', has(r'LX|LG|지인|하우시스|뷰프레임')), ('kcc', has(r'KCC|홈씨씨|영림|한화|휴그린|현대|금호|이건|윈체'))], wfull, per_py=True)
    screen = stat(r'방충', None, None, den=G('window'))
    groups.append(dict(
        id='window', label='창호(샷시)', icon='window', adGroup='창호', defaultOn=dict(under10=False, ten20=True, over20=True), total=None,
        choice=dict(label='창호 제품군', default='kcc', options=[
            dict(id='kcc', label='KCC·영림 계열', hint='', amount=amount(0, r_k(cw['kcc']['med'])), source=src('real', cw['kcc']['n'], '전체 교체로 보이는 견적 중 KCC·영림·한화 등 낱말이 있는 견적의 평당 중앙값')),
            dict(id='lx', label='LX 계열', hint='', amount=amount(0, r_k(cw['lx']['med'])), source=src('real', cw['lx']['n'], '전체 교체로 보이는 견적 중 LX(지인·하우시스) 낱말이 있는 견적의 평당 중앙값')),
        ]), qty=[],
        extras=settle('window', '창호(샷시)', None, [item('window', 'screen', '방충망 교체', screen, '방충망 줄 금액 중앙값')]),
        n=len(wfull)))
    REMOVED += [('창호 (샷시)', 'KCC (24~26T 로이) · LX 뷰프레임 베스트5 · KCC 이맥스클립', '"KCC·영림 계열 / LX 계열"(견적서에 적힌 브랜드 낱말로 가른 평당 중앙값). 값이 거꾸로이던 이맥스클립(평당 30만)은 뺌'),
                ('창호 추가 시공', '터닝도어 70만', '방문·목공의 세부 항목 "터닝도어"'), ('창호 추가 시공', '창호 철거비 35만', '창호 금액에 포함(따로 적힌 견적 15%)'),
                ('창호 추가 시공', '사다리차 20만', '마감·청소의 "사다리차·양중"'), ('창호 추가 시공', '방범창 25만', '뺌 — 실제 견적에 거의 없음')]

    # ── 3. 발코니 확장 ── 곳별 품목. 확장부 단열 줄은 목공으로 옮겨 센다(운영자 결정)
    def ex_lines(inc, exc=None):
        """확장 줄 한 줄 한 줄의 금액(한 줄 = 대개 한 곳)"""
        v = []
        ests = set()
        for e in FULL:
            for i in hits(e, inc, exc, ['expansion']):
                a = (i['amt'] or 0) * e['f'] / (i['qty'] if (i['qty'] and 1 < i['qty'] <= 4 and i['unit'] in ('개소', '실', '곳', '개')) else 1)
                if a >= 30 * MAN:
                    v.append(a)
                    ests.add((e['aid'], e['est']))
        return v, len(ests)
    ex_l = stat(r'거실', None, ['expansion'], den=G('expansion'))
    ex_k = stat(r'주방', None, ['expansion'], den=G('expansion'))
    ex_r_all = stat(r'방|침실', r'주방', ['expansion'], den=G('expansion'))
    room_lines, room_ests = ex_lines(r'방|침실', r'주방|거실')
    ex_tot = [e['g']['expansion'] for e in FULL if e['g']['expansion'] > 0]
    PATTERNS.setdefault('expansion', {})['room'] = ex_r_all['pat']
    room_item = dict(id='room', label='방 확장', amount=amount(r_man(med(room_lines))), defaultOn=False, rate=ex_r_all['rate'],
                     p25=r_man(q(room_lines, .25)), p75=r_man(q(room_lines, .75)),
                     qty=dict(unit='곳', auto=dict(steps=[dict(value=1)]), min=1, max=4, step=1),
                     source=src('real', len(room_lines), '확장 줄에 방만 적힌 줄(거실·주방 낱말 없음) 한 줄의 금액 중앙값 — %d줄·견적 %d건. 한 곳 값으로 봄' % (len(room_lines), room_ests)))
    groups.append(dict(
        id='expansion', label='발코니 확장', icon='expand', adGroup='확장·설비', defaultOn=dict(under10=False, ten20=False, over20=False), total=None, choice=None, qty=[],
        extras=[x for x in [
            item('expansion', 'living', '거실 확장', ex_l, '확장 줄에 "거실"이 적힌 견적의 금액 중앙값. 확장 합계 중앙 %d만(%d건)과 가장 가까워 기본 켜짐' % (med(ex_tot) / MAN, len(ex_tot)), kept=2000000, force=True),
            room_item,
            item('expansion', 'kitchen', '주방 확장', ex_k, '확장 줄에 "주방"이 적힌 견적의 금액 중앙값', kept=2500000, force=False),
        ] if x], n=len(ex_tot)))
    REMOVED += [('확장공사', '방 확장 100만 · 거실 확장 200만 · 주방 확장 250만 중 하나 + 개소 수', '거실·방(곳 수)·주방을 각각 켜고 끄는 품목으로(값은 실제 견적 줄 중앙값)'),
                ('확장공사', '외벽 e보드 단열 30만', '방문·목공의 세부 항목 "확장부 단열"'), ('확장공사', '확장 행위허가 + 동의서 60만', '마감·청소의 "동의서·허가 대행"')]

    # ── 4. 배관·설비 ── 욕실 방수·조적 줄을 여기로 모았다(운영자 결정). 항목 합
    bath_or_pl = lambda e: e['g']['bathroom'] > 0 or e['g']['plumbing'] > 0  # noqa: E731
    wp = stat(r'방수', None, None, den=bath_or_pl)
    zd = stat(r'젠다이|조적', None, None, den=bath_or_pl)
    pipe = stat(r'수도|배관|이설|이동|연장|수전', r'가스|난방|분배기|보일러|엑셀|방통', ['plumbing'], den=G('plumbing'))
    gas = stat(r'가스', None, None, den=None)
    dist = stat(r'분배기', None, None, den=G('plumbing'))
    # 난방 배관 교체(바닥 전체 철거·배관·미장): 난방 배관 줄 가운데 "전체·교체·신설" 낱말이 있고 확장부·부분 낱말이 없는 줄만
    HEAT_INC = r'난방\s*배관|난방\s*엑셀|난방엑셀|엑셀\s*배관|바닥\s*난방|바닥난방|보일러\s*배관|보일러배관'
    HEAT_WHOLE = r'전체|전실|교체|신설|재시공|엑셀\s*시공|엑셀시공'
    HEAT_EXC = r'확장|베란다|발코니|욕실|주방|부분|부위|일부|연장|연결|청소|검사|단열|라인|분배기'
    heat_all = stat(HEAT_INC + r'|방통|바닥\s*미장', r'분배기', None, den=None)
    heat_pp = []
    for e in E:
        if not e['py']:
            continue
        for i in hits(e, HEAT_INC, HEAT_EXC):
            if re.search(HEAT_WHOLE, i['name']) and (i['amt'] or 0) > 0:
                heat_pp.append(i['amt'] * e['f'] / e['py'])
    PATTERNS.setdefault('plumbing', {})['heating'] = (HEAT_INC, HEAT_EXC, None)
    heat_item = None
    if len(heat_pp) >= 5:
        # 운영자 요청 항목이라 10건에 못 미쳐도 넣되 "건수 적음"으로 표시한다(5건 미만이면 넣지 않는다)
        heat_item = dict(id='heating', label='난방 배관 교체', hint='20~30년 넘은 집·누수 이력', amount=amount(0, r_k(med(heat_pp))), defaultOn=False,
                         rate=round(len(heat_pp) / len(FULL) * 100), p25=r_man(q(heat_pp, .25) * 34), p75=r_man(q(heat_pp, .75) * 34),
                         source=dict(kind='real', n=len(heat_pp), thin=True,
                                     note='난방 배관 줄 가운데 전체·교체·신설 낱말이 있고 확장부·부분 낱말이 없는 줄의 평당 중앙값(평당 %.1f~%.1f만). 바닥 전체 철거·배관·미장. 난방·방통·미장 줄 전체는 %d건 중앙 %d만(대부분 확장부 배관 연장)'
                                          % (q(heat_pp, .25) / MAN, q(heat_pp, .75) / MAN, heat_all['n'], heat_all['med'] / MAN)))
    pl_tot = [e['g']['plumbing'] for e in FULL if e['g']['plumbing'] > 0]
    pl_items = [x for x in [
        item('plumbing', 'waterproof', '욕실 방수', wp, '방수 줄 금액 중앙값(욕실·설비 어느 칸에 적혔든)', extra=dict(ridesWith='bathroom')),
        item('plumbing', 'zendai', '조적 젠다이', zd, '젠다이·조적 줄 금액 중앙값', kept=300000),
        item('plumbing', 'pipe', '수도·배수 배관', pipe, '설비 줄 가운데 수도·배수 배관 이설 줄 금액 중앙값'),
        item('plumbing', 'gas', '가스 배관 철거·이동', gas, '가스 줄 금액 중앙값'),
        item('plumbing', 'distributor', '분배기 교체', dist, '분배기 줄 금액 중앙값', kept=4300000),
        heat_item,
    ] if x]
    # 항목 합 묶음: 따로 적힌 비율이 높은 순으로 켜되, 합이 설비 합계 중앙값에 가장 가까운 데까지만 기본 켜짐
    cands = sorted([x for x in pl_items if x['id'] != 'heating'], key=lambda z: -z['rate'])
    best_k, best_gap, run = 1, None, 0
    for k, x in enumerate(cands, 1):
        run += ev(x['amount'], 34)
        gap = abs(run - med(pl_tot))
        if best_gap is None or gap < best_gap:
            best_k, best_gap = k, gap
    for k, x in enumerate(cands, 1):
        was = x['defaultOn']
        x['defaultOn'] = k <= best_k
        if was and not x['defaultOn']:
            NOTES.append('배관·설비: "%s"(따로 적힌 비율 %d%%)을 기본 꺼짐으로 돌림 — 켜 두면 기본 켜짐 합이 설비 합계 중앙 %d만을 넘음' % (x['label'], x['rate'], med(pl_tot) / MAN))
    groups.append(dict(
        id='plumbing', label='배관·설비', icon='pipe', adGroup='확장·설비', defaultOn=dict(under10=False, ten20=True, over20=True), total=None, choice=None, qty=[],
        extras=pl_items, n=len(pl_tot),
        _check=dict(name='배관·설비 기본 켜짐 합', value=sum(ev(x['amount'], 34) for x in pl_items if x['defaultOn']), median=med(pl_tot), n=len(pl_tot))))
    REMOVED += [('설비공사', '분배기+가지관 교체 430만(견적 1건 근거)', '"분배기 교체"(실제 견적 줄 중앙값)와 "난방 배관 교체"로 나눔'),
                ('설비공사', '욕실 기초설비 30만/실 · 조적(젠다이) 30만/개소', '"욕실 방수" · "조적 젠다이" · "수도·배수 배관"')]

    # ── 5. 전기·조명 ──
    dl_q, dl_up = [], []
    for e in E:
        if not e['py']:
            continue
        h = [i for i in hits(e, r'다운라이트|매입등|매립등', r'타공') if i['qty'] and i['unit'] in ('개', 'ea', '개소', 'set', '세트') and 3 <= i['qty'] <= 120]
        if h:
            dl_q.append((e['py'], sum(i['qty'] for i in h)))
            dl_up += [i['up'] * e['f'] for i in h if i['up'] and 2000 <= i['up'] * e['f'] <= 50000]
    qa, qb = theil([x[0] for x in dl_q], [x[1] for x in dl_q])
    dl = stat(r'다운라이트|매입등|매립등', None, ['electrical'], den=G('electrical'))
    PATTERNS.setdefault('electrical', {})['downlight'] = dl['pat']
    el = G('electrical')
    el_items = [
        item('electrical', 'switch', '스위치·콘센트 교체', stat(r'스위치|콘센트', r'인덕션|전용|단독|에어컨|증설|신설|이설|추가', ['electrical'], den=el), '스위치·콘센트 줄 금액 중앙값'),
        dict(id='downlight', label='매립등', hint='다운라이트', amount=amount(r_k(med(dl_up))), defaultOn=dl['rate'] >= DEFAULT_ON_RATE, rate=dl['rate'], p25=r_man(dl['p25']), p75=r_man(dl['p75']),
             qty=dict(unit='개', auto=dict(fixed=round(qa, 1), perPyeong=round(qb, 2)), min=2, max=120, step=2),
             source=src('real', len(dl_up), '매립등 줄의 개당 값 중앙값(%d줄, 등기구 값). 개수는 견적서에 적힌 개수를 평형에 맞춘 직선(%d건). 매립등 줄 전체 금액은 중앙 %d만(%d건)' % (len(dl_up), len(dl_q), dl['med'] / MAN, dl['n']))),
        item('electrical', 'induction', '인덕션 전용 배선', stat(r'인덕션|전용선|단독배선|단독 배선', r'인덕션\s*(쿡탑|설치$)|하이라이트', None, den=el), '인덕션·전용선 줄 금액 중앙값', kept=300000),
        item('electrical', 'indirect', '간접조명', stat(r'간접|라인조명|T5|티5', None, None, den=el), '간접조명·라인조명 줄 금액 중앙값'),
        item('electrical', 'fan', '실링팬', stat(r'실링팬', None, None, den=el), '실링팬(기기·설치) 줄 금액 중앙값', kept=440000),
        item('electrical', 'detector', '화재감지기 교체', stat(r'감지기', None, None, den=el), '감지기 줄 금액 중앙값'),
        item('electrical', 'intercom', '인터폰·비디오폰', stat(r'인터폰|비디오폰|월패드', None, None, den=el), '인터폰·비디오폰 줄 금액 중앙값'),
        item('electrical', 'rewire', '전체 배선 교체', stat(r'배선\s*(전체|교체)|전체\s*배선|전기\s*배선|배선공사|전선\s*교체', None, ['electrical'], den=el), '배선 교체 줄 금액 중앙값'),
        item('electrical', 'panel', '분전함·차단기 교체', stat(r'분전함|분전반|차단기|두꺼비', None, None, den=el), '분전함·차단기 줄 금액 중앙값'),
    ]
    el_total = amount(fit['electrical']['fixed'])

    def auto_q(x, py):
        au = x['qty']['auto']
        if 'steps' in au:
            return next(s['value'] for s in au['steps'] if 'upTo' not in s or py <= s['upTo'])
        return round((au['fixed'] + au['perPyeong'] * py) / x['qty']['step']) * x['qty']['step']
    groups.append(dict(
        id='electrical', label='전기·조명', icon='bolt', adGroup='전기·조명', defaultOn=dict(under10=True, ten20=True, over20=True),
        total=el_total, totalSource=src('fit', fit['electrical']['n'], '전기·조명 합계 중앙값(평형과 거의 무관)'), choice=None, qty=[],
        extras=settle('electrical', '전기·조명', el_total, el_items, auto_q), n=fit['electrical']['n']))
    REMOVED += [('전기공사', '스위치·콘센트 브랜드 3종(진흥&나노 / 베코보노 / 르그랑)', '세부 항목 "스위치·콘센트 교체" 한 줄(브랜드 선택 뺌)'),
                ('전기공사', '다운라이트 2인치 수량(기본 10개)', '세부 항목 "매립등" — 개수는 평형에서 자동, 고칠 수 있음'), ('전기공사', '간접조명 T5 길이(m, 기본 20m)', '세부 항목 "간접조명" 한 줄(길이가 읽힌 견적이 적어 길이 입력은 뺌)'),
                ('조명', '방등·현관 센서등·주방 일자등 수량(각 10개)', '전기·조명 뼈대 금액에 포함(수량 입력 뺌)'), ('조명', '실링팬 29만 + 실링팬 설치(보강) 15만', '세부 항목 "실링팬" 한 줄')]

    # ── 6. 시스템 에어컨 ── 업체 단가표 2종 기준(2026-12-22 운영자 지시 "내가 준 자료를 기준으로")
    #   제품군(주요 선택) × 실내기 대수 × 평형 → 단가표 한 칸. 단가표 숫자는 AC_TABLE_A·AC_TABLE_B(맨 아래 상수)에 그대로 옮겨 두었다.
    #   수집 견적은 기본 선택·평형별 기본 대수를 정하고 견주는 데만 쓴다.
    ac = []
    for e in E:
        if e['g']['aircon'] <= 0:
            continue
        h = [i for i in hits(e, r'에어컨|실내기|천장형', r'배관|전기|철거|단내림|목공|실외기|리모컨|드레인', ['aircon'])
             if i['qty'] and i['unit'] in ('대', '개', 'ea', 'set', '세트') and 1 <= i['qty'] <= 8]
        if h:
            ac.append((sum(i['qty'] for i in h), e['g']['aircon'], e['py']))
    ac = [x for x in ac if 2 <= x[0] <= 8 and x[1] / x[0] >= 60e4]
    ac_den = lambda e: e['g']['aircon'] > 0  # noqa: E731
    ac_rate = lambda inc: stat(inc, None, ['aircon'], den=ac_den, sample=E)['rate']  # noqa: E731
    tsrc = lambda note: src('table', None, note)  # noqa: E731
    rows = []
    for upTo, pick in AC_PICK:
        for units, (hp, tag) in sorted(pick.items()):
            r = next(r for r in AC_TABLE_A if r[0] == hp and r[1] == tag and r[2] == units)
            for cid, col in (('lg_premium', 3), ('samsung_std', 4), ('samsung_infinity', 5)):
                row = dict(choice=cid, units=units, price=r[col] * MAN, spec='실외기 %s' % hp)
                if upTo is not None:
                    row['upTo'] = upTo
                rows.append(row)
    for units, (hp, price) in sorted(AC_TABLE_B.items()):
        rows.append(dict(choice='samsung_mupung', units=units, price=price * MAN, spec='실외기 %s' % hp))
    opts = [dict(id=cid, label=lab, **({'hint': hint} if hint else {}), source=tsrc(note)) for cid, lab, hint, note in AC_OPTIONS]
    groups.append(dict(
        id='aircon', label='시스템 에어컨', icon='snow', adGroup='에어컨', defaultOn=dict(under10=False, ten20=False, over20=False),
        total=None, totalSource=tsrc(AC_SOURCE_NOTE),
        choice=dict(label='제품군', default='samsung_std', options=opts),
        qty=[dict(id='units', label='실내기', unit='대', auto=dict(steps=AC_DEFAULT_UNITS), min=2, max=7, step=1, unitPrice=0, inBase=False,
                  source=tsrc('평형별 기본 대수 = 단가표의 평형 표시 + 수집 견적의 대수 분포(새분류표.md)'))],
        table=dict(qtyId='units', basis='업체 단가표 2종 기준 · 부가세·실외기 전원선 별도', rows=rows),
        extras=[
            dict(id='angle', label='실외기 난간 앵글 작업', amount=amount(15 * MAN), defaultOn=False, rate=ac_rate(r'앵글'),
                 source=tsrc('자료 A 10만(외부 앵글·작업비) · 자료 B 15만(난간 앵글) → 15만(예산을 모자라지 않게 높은 쪽)')),
            dict(id='double', label='실외기 2단 설치', amount=amount(10 * MAN), defaultOn=False, rate=ac_rate(r'2단|이단'),
                 source=tsrc('자료 A: 빈 창 실외기 2단 올림 설치대 10만')),
            dict(id='uv', label='UV 기능', hint='대당 10만', amount=amount(10 * MAN), perQty='units', defaultOn=False, rate=ac_rate(r'UV|유브이'),
                 source=tsrc('자료 B(삼성 무풍): UV 기능 대당 10만')),
            dict(id='purify', label='공기청정 기능', amount=amount(30 * MAN), defaultOn=False, rate=ac_rate(r'공기\s*청정'),
                 source=tsrc('자료 B(삼성 무풍): 공기청정 기능 추가 30만')),
        ],
        n=len(ac), _ac=ac))
    REMOVED += [('시스템 에어컨', '삼성 기본형 137.5만 / LG 기본형 160만(대당)', '제품군 선택(삼성 무풍·삼성 일반형·LG 프리미엄·삼성 인피니티) × 실내기 대수 — 업체 단가표 2종 기준'),
                ('시스템 에어컨', '에어컨 단내림 목공 35만/실', '방문·목공의 세부 항목 "에어컨 단내림"'),
                ('시스템 에어컨', '에어컨 전기작업 50만', '뺌 — 따로 적힌 견적이 거의 없음(실외기 전원선은 단가표에서도 별도)')]

    # ── 7. 방문·목공 ── 공정 합계 직선. 확장부 단열·에어컨 단내림·터닝도어는 목공 세부 항목(운영자 결정). 중문 줄은 현관 중문으로 옮겨 센다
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
    du = dict(frame=[], leaf=[])
    for e in E:
        for i in hits(e, r'방문|문짝|ABS|도어', r'중문|현관|터닝|손잡이|경첩|도어락|스토퍼|철거|필름|페인트|가스켓|클로저|문틀만|욕실', ['woodwork']):
            if not (i['qty'] and i['up'] and i['unit'] in ('조', '짝', '개', 'ea', 'set', '세트', '개소', '틀')):
                continue
            up = i['up'] * e['f']
            if 10e4 <= up <= 120e4:
                du['frame' if re.search(r'문틀|틀\s*포함|문선|세트|set|/틀|\+틀', i['name'], re.I) else 'leaf'].append(up)
    ww = G('woodwork')
    door_st = stat(r'방문|문짝|ABS|도어|문틀|문선', r'중문|현관|터닝|손잡이|경첩|도어락|스토퍼|철거|필름|페인트|가스켓|클로저', ['woodwork'], den=ww)
    PATTERNS.setdefault('woodwork', {})['doors'] = door_st['pat']
    ww_total = amount(fit['woodwork']['fixed'], fit['woodwork']['perPyeong'])
    ww_items = [
        dict(id='doors', label='방문', amount=amount(r_man(med(du['frame']))), amountByChoice=dict(leaf=amount(r_man(med(du['leaf']))), frame=amount(r_man(med(du['frame'])))),
             defaultOn=door_st['rate'] >= DEFAULT_ON_RATE, rate=door_st['rate'], p25=r_man(door_st['p25']), p75=r_man(door_st['p75']), locked=True,
             qty=dict(unit='개', auto=dict(steps=[dict(upTo=29, value=int(dq['a'][0])), dict(upTo=39, value=int(dq['b'][0])), dict(value=int(dq['c'][0]))]), min=1, max=12, step=1),
             source=src('real', len(du['leaf']) + len(du['frame']), '방문 줄의 한 조 값 중앙값(문틀 낱말 없는 줄 %d줄 %d만 / 문틀·세트 낱말 있는 줄 %d줄 %d만). 문 수는 견적서에 적힌 수의 중앙값(20평대 %s·30평대 %s·40평대 %s, %d건). 방문 줄 전체 금액은 중앙 %d만(%d건)'
                        % (len(du['leaf']), med(du['leaf']) / MAN, len(du['frame']), med(du['frame']) / MAN, dq['a'][0], dq['b'][0], dq['c'][0], dq['a'][1] + dq['b'][1] + dq['c'][1], door_st['med'] / MAN, door_st['n']))),
        item('woodwork', 'molding', '몰딩·걸레받이', stat(r'몰딩|걸레받이', r'철거', ['woodwork'], den=ww), '몰딩·걸레받이 줄 금액 중앙값'),
        item('woodwork', 'hardware', '문 손잡이·경첩', stat(r'손잡이|경첩|스토퍼|도어스톱', r'도어락', ['woodwork'], den=ww), '문 손잡이·경첩 줄 금액 중앙값'),
        item('woodwork', 'ceiling', '천장 정리', stat(r'천장|천정|등박스|우물|평탄화', r'몰딩|에어컨|단내림|욕실|도배', ['woodwork'], den=ww), '천장(등박스 철거·평탄화) 줄 금액 중앙값', kept=600000),
        item('woodwork', 'turning', '터닝도어', stat(r'터닝', None, ['woodwork'], den=ww), '터닝도어 줄 금액 중앙값', kept=700000, hint='발코니 출입문'),
        item('woodwork', 'insulation', '확장부 단열', stat(r'단열|이보드|아이소핑크', None, ['woodwork'], den=ww), '단열 줄 금액 중앙값(확장 칸에 적힌 단열 줄 포함)', kept=300000),
        item('woodwork', 'partition', '가벽·파티션', stat(r'가벽|파티션|벽체|간살', r'욕실|유리', ['woodwork'], den=ww), '가벽·파티션 줄 금액 중앙값'),
        item('woodwork', 'artwall', '아트월·TV 벽', stat(r'아트월|TV|티비|템바', None, ['woodwork'], den=ww), '아트월·TV 벽 줄 금액 중앙값', kept=700000),
        item('woodwork', 'aircon_ceiling', '에어컨 단내림', stat(r'단내림|커튼박스', None, ['woodwork', 'aircon'], den=ww), '단내림 줄 금액 중앙값', kept=350000),
    ]
    groups.append(dict(
        id='woodwork', label='방문·목공', icon='door', adGroup='목공', defaultOn=dict(under10=True, ten20=True, over20=True),
        total=ww_total, totalSource=src('fit', fit['woodwork']['n'], '목공 합계를 평형에 맞춘 직선(방문·몰딩·걸레받이·보수 목공·단열·단내림·터닝도어 줄 포함, 중문 줄 제외)'),
        choice=dict(label='방문', default='frame', options=[
            dict(id='leaf', label='방문만 교체', hint='문짝', source=src('real', len(du['leaf']), '문틀 낱말이 없는 방문 줄의 한 조 값 중앙값')),
            dict(id='frame', label='문틀까지 교체', hint='문짝+문틀', source=src('real', len(du['frame']), '문틀·세트 낱말이 있는 방문 줄의 한 조 값 중앙값')),
        ]), qty=[], extras=settle('woodwork', '방문·목공', ww_total, ww_items, auto_q), n=fit['woodwork']['n']))
    REMOVED += [('방문 교체', '리움/보급형 25만 · ABS문+9MM문선+도무스+이지경첩 50만 · 예림 문짝+9MM합판문틀 제작 37만', '"방문만 교체 / 문틀까지 교체"(값은 실제 견적 한 조 중앙값). 문 수는 평형에서 자동'),
                ('몰딩·걸레받이', '3종(3전 몰딩+4전 걸레받이 등, 평당)', '세부 항목 "몰딩·걸레받이" 한 줄'), ('아트월·TV가벽', '3종(70·150·200만)', '세부 항목 "아트월·TV 벽" 한 줄'), ('천장 공사', '3종(60·250·220만)', '세부 항목 "천장 정리" 한 줄')]

    # ── 8. 현관 중문 ── 목공 칸에 적힌 중문 줄도 여기로 모았다
    cm = cue('middledoor', ['middledoor'], [('sliding3', has(r'연동|초슬림|슬림')), ('swing', has(r'스윙|여닫이|슬라이딩|미닫이'))], FP)
    groups.append(dict(
        id='middledoor', label='현관 중문', icon='gate', adGroup='목공', defaultOn=dict(under10=True, ten20=True, over20=True), total=None,
        choice=dict(label='여는 방식', default='sliding3', options=[
            dict(id='sliding3', label='3연동문', hint='', amount=amount(r_man(cm['sliding3']['med'])), source=src('real', cm['sliding3']['n'], '"연동" 낱말이 있는 중문 견적 금액 중앙값')),
            dict(id='swing', label='여닫이·미닫이문', hint='스윙·원슬라이딩', amount=amount(r_man(cm['swing']['med'])), source=src('real', cm['swing']['n'], '스윙·여닫이·슬라이딩 낱말이 있는 중문 견적 금액 중앙값')),
        ]), qty=[], extras=[], n=cm['sliding3']['n'] + cm['swing']['n']))
    REMOVED += [('중문', '초슬림 3연동 80만 · 원슬라이딩 3종(115·150·140만)', '"3연동문 / 여닫이·미닫이문"(브랜드·프레임 선택 뺌)')]

    # ── 9·10. 욕실 / 타일 ── 견적서는 둘을 한 공정에 적으므로 합계 금액식에서 타일 항목을 떼어 낸다. 방수·조적 줄은 배관·설비로 옮겨 센다
    bt = G('bathroom')
    t_ent = stat(r'현관', r'중문|문틀', ['bathroom'], den=bt)
    t_kit = stat(r'주방', r'발코니|베란다', ['bathroom'], den=bt)
    t_ver = stat(r'베란다|발코니|세탁실|다용도', None, ['bathroom'], den=bt)
    tile_items = [x for x in [
        item('tile', 'entrance', '현관 타일', t_ent, '욕실·타일 견적에서 현관 타일 줄 금액 중앙값'),
        item('tile', 'veranda', '베란다 타일', t_ver, '베란다·발코니·세탁실 타일 줄 금액 중앙값'),
        item('tile', 'kitchen', '주방 벽 타일', t_kit, '주방 벽 타일 줄 금액 중앙값'),
    ] if x]
    tile_sum = sum(x['amount']['fixed'] for x in tile_items if x['defaultOn'])
    cb = cue('bathroom', ['bathroom'], [('import', has(r'아메리칸|스탠다드|콜러|토토|그로헤|한스그로헤|수입\s*도기|수입도기')), ('domestic', has(r'대림|이누스|계림|로얄|동서'))], FP, per_py=True)

    def bath_n(e):
        # 견적서가 욕실 칸에 적은 줄(옮기기 전) 이름에서 "공용/거실"과 "안방/부부" 낱말을 본다
        t = ' '.join(i['name'] for i in e['items'] if i['p0'] == 'bathroom')
        a = bool(re.search(r'공용|거실', t))
        b = bool(re.search(r'안방|부부', t))
        return 2 if (a and b) else (1 if (a != b) else None)
    # 욕실 수 차이는 견적서가 욕실 칸에 적은 금액(방수·조적을 옮기기 전) 기준으로 본다 — 운영자가 확인한 값과 같은 기준
    bx = [(e['py'], e['bath0'], bath_n(e)) for e in CLEAN if e['bath0'] > 0 and bath_n(e)]
    ba, bb = theil([x[0] for x in bx], [x[1] for x in bx])
    r1 = [a - (ba + bb * p) for p, a, n_ in bx if n_ == 1]
    r2 = [a - (ba + bb * p) for p, a, n_ in bx if n_ == 2]
    bath_delta = r_man(med(r2) - med(r1))
    bath_total = amount(-tile_sum, fit['bathroom']['perPyeong'])
    bath_opts = [dict(id='domestic', label='국산 도기', hint='대림·이누스 등', factor=1.0, source=src('fit', cb['domestic']['n'], '기준 선택지(공정 합계 중앙값)'))]
    if cb.get('import', {}).get('n', 0) >= MIN_THIN and cb.get('domestic', {}).get('n', 0) >= MIN_REAL:
        bath_opts.append(dict(id='import', label='수입 도기', hint='아메리칸스탠다드 등', factor=round(cb['import']['med'] / cb['domestic']['med'], 3),
                              source=src('ratio', cb['import']['n'], '수입 도기 낱말 견적 평당 %.1f만 ÷ 국산 도기 낱말 견적 평당 %.1f만(도기 말고 같이 달라진 타일·수전 차이도 들어 있음)' % (cb['import']['med'] / MAN, cb['domestic']['med'] / MAN))))
    bath_items = [
        item('bathroom', 'tub', '욕조', stat(r'욕조', r'철거|파티션', ['bathroom'], den=bt), '욕조 줄 금액 중앙값'),
        item('bathroom', 'grout', '줄눈 시공', stat(r'줄눈|매지|에폭시|케라폭시', None, None, den=bt), '줄눈(케라폭시 등) 줄 금액 중앙값', kept=300000),
        item('bathroom', 'cabinet', '욕실장·거울장', stat(r'욕실장|거울장|수건장|슬라이딩장|수납장', None, ['bathroom'], den=bt), '욕실장·거울장 줄 금액 중앙값'),
        item('bathroom', 'partition', '샤워 파티션·부스', stat(r'파티션|샤워부스|샤워\s*부스|유리\s*칸막이', None, ['bathroom'], den=bt), '파티션·샤워부스 줄 금액 중앙값'),
    ]
    groups.append(dict(
        id='bathroom', label='욕실', icon='bath', adGroup='욕실', defaultOn=dict(under10=True, ten20=True, over20=True),
        total=bath_total, totalSource=src('fit', fit['bathroom']['n'], '욕실·타일 합계(방수·조적 줄을 뺀 평당 %.1f만)에서 타일 묶음 %d만을 뺀 나머지' % (fit['bathroom']['perPyeong'] / MAN, tile_sum / MAN)),
        choice=dict(label='도기', default='domestic', options=bath_opts),
        qty=[dict(id='baths', label='욕실', unit='곳', auto=dict(steps=[dict(upTo=22, value=1), dict(value=2)]), min=1, max=3, step=1, unitPrice=bath_delta, inBase=True,
                  source=src('real', len(r1), '평형을 맞춘 뒤 욕실 두 곳 견적(%d건)과 한 곳 견적(%d건)의 금액 차이(방수·조적 포함 기준). 한 곳을 더하거나 뺄 때 이 값만큼 움직임' % (len(r2), len(r1))))],
        extras=settle('bathroom', '욕실', bath_total, bath_items), n=fit['bathroom']['n']))
    groups.append(dict(id='tile', label='타일', icon='tile', adGroup='타일', defaultOn=dict(under10=True, ten20=True, over20=True), total=None, choice=None, qty=[], extras=tile_items, n=t_ent['den']))
    REMOVED += [('욕실', '품목 14개(양변기·세면기·수전·악세사리·파티션·슬라이딩장·돔천장·젠다이·타일 자재·시공비·줄눈 등)를 하나씩 선택', '"도기" 한 가지 + 욕실 수 + 세부 항목. 방수·젠다이는 배관·설비로'),
                ('타일', '현관타일 3종 · 주방 벽타일 3종 · 베란다 타일 2종', '켜고 끄기 3줄(값은 실제 견적 줄 중앙값)')]

    # ── 11·12. 주방 / 수납가구 ── 견적서는 둘을 '가구'로 함께 적으므로 합계 금액식에서 수납가구 항목을 떼어 낸다
    fn = G('furniture')
    f_shoe = stat(r'신발장|현관장', r'철거|필름', ['furniture'], den=fn, per_py=True)
    f_clos = stat(r'붙박이|장롱', r'철거|필름', ['furniture'], den=fn, per_py=True)
    storage_items = [x for x in [
        item('storage', 'shoe', '신발장', f_shoe, '신발장 줄 금액의 평당 중앙값', per_py=True),
        item('storage', 'closet', '붙박이장', f_clos, '붙박이장 줄 금액의 평당 중앙값', per_py=True),
        item('storage', 'dresser', '화장대', stat(r'화장대|파우더', None, ['furniture'], den=fn), '화장대 줄 금액 중앙값'),
        item('storage', 'veranda', '베란다 창고장', stat(r'창고장|베란다.*장|발코니.*장', None, ['furniture'], den=fn), '베란다 창고장·수납장 줄 금액 중앙값', kept=480000),
    ] if x]
    storage_pp = sum(x['amount']['perPyeong'] for x in storage_items if x['defaultOn'])
    ck = cue('furniture', ['furniture'], [('stone', has(r'세라믹|엔지니어드|칸스톤|하이막스|스톤')), ('solid', has(r'인조'))], FP, per_py=True)
    kit_total = amount(0, fit['furniture']['perPyeong'] - storage_pp)
    kit_items = [
        item('kitchen', 'fridge', '냉장고장', stat(r'냉장고장|냉장고\s*장|냉장고', r'철거', ['furniture'], den=fn), '냉장고장 줄 금액 중앙값', kept=750000),
        item('kitchen', 'appliance', '빌트인 가전', stat(r'쿡탑|인덕션|하이라이트|식기세척|오븐|후드|정수기|전기레인지', r'배선|전용|단독|콘센트|장$', ['furniture', 'appliance'], den=fn), '쿡탑·후드·식기세척기 등 가전 줄 금액 중앙값(가구 칸과 가전 칸에 적힌 줄)', hint='쿡탑·후드·식기세척기'),
        item('kitchen', 'tall', '키큰장', stat(r'키큰장|키큰\s*장', None, ['furniture'], den=fn), '키큰장 줄 금액 중앙값', kept=750000),
        item('kitchen', 'island', '아일랜드·식탁', stat(r'아일랜드|식탁', None, ['furniture'], den=fn), '아일랜드·식탁 줄 금액 중앙값', kept=750000),
    ]
    groups.append(dict(
        id='kitchen', label='주방', icon='kitchen', adGroup='주방', defaultOn=dict(under10=True, ten20=True, over20=True),
        total=kit_total, totalSource=src('fit', fit['furniture']['n'], '주방·가구 합계(평당 %.1f만)에서 수납가구 기본 켜짐 항목(평당 %.1f만)을 뺀 나머지' % (fit['furniture']['perPyeong'] / MAN, storage_pp / MAN)),
        choice=dict(label='상판', default='solid', options=[
            dict(id='solid', label='인조대리석 상판', hint='', add=amount(0, 0), source=src('fit', ck['solid']['n'], '기준 선택지(공정 합계 중앙값)')),
            dict(id='stone', label='세라믹·엔지니어드스톤 상판', hint='', add=amount(0, r_k(ck['stone']['med'] - ck['solid']['med'])),
                 source=src('ratio', ck['stone']['n'], '세라믹·엔지니어드스톤 낱말 견적 평당 %.1f만 − 인조대리석 낱말 견적 평당 %.1f만(상판 말고 같이 달라진 가구 차이도 들어 있음)' % (ck['stone']['med'] / MAN, ck['solid']['med'] / MAN))),
        ]), qty=[], extras=settle('kitchen', '주방', kit_total, kit_items), n=fit['furniture']['n']))
    groups.append(dict(id='storage', label='수납가구', icon='closet', adGroup='가구', defaultOn=dict(under10=True, ten20=True, over20=True), total=None, choice=None, qty=[], extras=storage_items, n=f_shoe['den']))
    REMOVED += [('주방 (싱크대)', '상하부장 3종(무브랜드/PET EO/한솔)·상판 3종·싱크볼·수전·후드·쿡탑 선택, 싱크대 길이(m)', '"상판" 한 가지 선택(주방 금액은 주방·가구 합계에서 맞춤). 후드·쿡탑은 세부 항목 "빌트인 가전"'),
                ('주방 추가 옵션', '홈바장', '뺌 — 따로 적힌 견적 4%'), ('가구', '붙박이장 3종(자당 13·15·18만)·크기(자)·슬라이딩 도어 변경', '"붙박이장" 한 줄(값은 실제 견적 평당 중앙값)'), ('가구', '신발장 3종', '"신발장" 한 줄')]

    # ── 13. 필름 ──
    cf = cue('film', ['film'], [('window', has(r'샷시|샤시|창호|창틀')), ('doors', has(r'문틀|문선|방문|도어|몰딩|가구|신발장|붙박이')), ('entrance', has(r'현관문|방화문|현관'))], FP)
    groups.append(dict(
        id='film', label='필름', icon='film', adGroup='도장·필름', defaultOn=dict(under10=True, ten20=True, over20=True), total=None,
        choice=dict(label='필름 범위', default='doors', options=[
            dict(id='entrance', label='현관문만', hint='현관문·방화문', amount=amount(r_man(cf['entrance']['med'])), source=src('real', cf['entrance']['n'], '현관문·방화문 낱말만 있는 필름 견적 금액 중앙값')),
            dict(id='doors', label='방문·문틀', hint='문·문틀·가구 일부', amount=amount(r_man(cf['doors']['med'])), source=src('real', cf['doors']['n'], '문·문틀 낱말이 있고 창틀 낱말은 없는 필름 견적 금액 중앙값')),
            dict(id='window', label='창틀 포함', hint='창틀·문·가구', amount=amount(r_man(cf['window']['med'])), source=src('real', cf['window']['n'], '창틀(샷시) 낱말이 있는 필름 견적 금액 중앙값')),
        ]), qty=[], extras=[], n=sum(v['n'] for v in cf.values())))
    REMOVED += [('필름', '3종(58·170·324만, 자재 이름 묶음)', '"필름 범위" 3단(값은 범위 낱말이 적힌 실제 견적 중앙값)')]

    # ── 14. 도배 ──
    cwp = cue('wallpaper', ['wallpaper'], [('diamant', has(r'디아망|수입|프리미엄|디아만')), ('hapji', has(r'합지')), ('silk', has(r'실크'))], FP, per_py=True)
    wp_total = amount(fit['wallpaper']['fixed'], fit['wallpaper']['perPyeong'])
    groups.append(dict(
        id='wallpaper', label='도배', icon='wall', adGroup='도배·바닥', defaultOn=dict(under10=True, ten20=True, over20=True),
        total=wp_total, totalSource=src('fit', fit['wallpaper']['n'], '도배 합계를 평형에 맞춘 직선'),
        choice=dict(label='벽지', default='silk', options=[
            dict(id='silk', label='실크벽지', hint='', factor=1.0, source=src('fit', cwp['silk']['n'], '기준 선택지(공정 합계 중앙값)')),
            dict(id='diamant', label='디아망·수입 실크', hint='', factor=round(cwp['diamant']['med'] / cwp['silk']['med'], 3),
                 source=src('ratio', cwp['diamant']['n'], '디아망·수입 낱말 견적 평당 %.1f만 ÷ 실크 낱말 견적 평당 %.1f만' % (cwp['diamant']['med'] / MAN, cwp['silk']['med'] / MAN))),
        ]), qty=[],
        extras=settle('wallpaper', '도배', wp_total, [item('wallpaper', 'putty', '벽면 밑작업', stat(r'퍼티|부직포|밑작업|초배', None, None, den=G('wallpaper')), '퍼티·부직포·초배 줄 금액 중앙값', hint='퍼티·부직포')]),
        n=fit['wallpaper']['n'], _hapji=cwp.get('hapji')))
    hj = cwp.get('hapji') or dict(n=0, med=0)
    REMOVED += [('도배', '합지(평당 3만)', '넣지 않음 — 합지가 적힌 견적 %d건뿐이고 평당 %.1f만으로 실크(%.1f만)보다 싸지 않음' % (hj['n'], hj['med'] / MAN, cwp['silk']['med'] / MAN)),
                ('도배', '실크 2종(개나리/LX 베스띠) · 디아망', '"실크벽지 / 디아망·수입 실크"'), ('도배', '천정 도배 포함(켜고 끄기)', '도배 금액에 포함(따로 적힌 견적 13%)')]

    # ── 15. 바닥 ── 자재 낱말별 평당 중앙값. 바닥 타일은 집 전체를 타일로 한 견적만(마루·장판 줄이 없는 견적)
    cfl = cue('flooring', ['flooring'], [('mixed', lambda t: bool(re.search(r'포세린|타일', t)) and bool(re.search(r'마루|장판|데코', t))), ('tile', has(r'포세린|타일')),
                                        ('wood', lambda t: '마루' in t and '장판' not in t), ('vinyl', lambda t: '장판' in t and '마루' not in t)], FP, per_py=True)
    tl = cfl.get('tile', dict(n=0))
    # 바닥 타일: 집 전체를 타일로 한 견적이 없어(%d건) 바닥 타일 "항목 줄 단가"로 잡는다(2026-12-22 운영자 "견적 수집함에서 가져다 써").
    #   거실·주방·방 바닥 타일(또는 600각·800각·포세린) 줄 중 단위가 평·㎡ 인 줄의 평당 단가. 현관·전실·베란다·욕실·다용도실·싱크대 벽·장판 타일무늬·마루는 뺀다.
    ft = []
    for e in E:
        for i in e['items']:
            t = i['name'] + ' ' + i['spec'] + ' ' + i['brand']
            if not FT_TILE.search(t) or FT_EXC.search(t) or not (FT_FLOOR.search(t) or i['process'] == 'flooring'):
                continue
            if not (FT_ROOM.search(t) or FT_BIG.search(t)) or i['unit'] not in ('평',) + FT_M2:
                continue
            per = i['up'] if i['up'] else ((i['amt'] / i['qty']) if i['amt'] and i['qty'] else None)
            if per:
                ft.append(per * (3.3058 if i['unit'] in FT_M2 else 1) * e['f'])
    if len(ft) >= 5:
        tile_opt = dict(amount=amount(0, r_man(med(ft))), source=src('real', len(ft), '바닥 타일 항목 단가(평·㎡ 줄) 중앙값 %.1f만 → %d만, 절반 범위 %.1f~%.1f만. 거실·주방·방 바닥 줄(현관·베란다·욕실·싱크대 벽 뺌). 집 전체 타일 견적은 %d건'
                                                                     % (med(ft) / MAN, r_man(med(ft)) / MAN, q(ft, .25) / MAN, q(ft, .75) / MAN, tl['n'])))
    else:
        tile_opt = dict(amount=amount(0, 200000), source=src('kept', len(ft), '기존 단가 유지(평당 20만). 바닥 타일 항목 줄 %d건뿐' % len(ft)))
    groups.append(dict(
        id='flooring', label='바닥', icon='floor', adGroup='도배·바닥', defaultOn=dict(under10=True, ten20=True, over20=True), total=None,
        choice=dict(label='바닥재', default='wood', options=sorted([
            dict(id='vinyl', label='장판', hint='', amount=amount(0, r_k(cfl['vinyl']['med'])), source=src('real', cfl['vinyl']['n'], '장판 낱말 견적의 평당 중앙값')),
            dict(id='wood', label='강마루', hint='', amount=amount(0, r_k(cfl['wood']['med'])), source=src('real', cfl['wood']['n'], '마루 낱말 견적의 평당 중앙값')),
            dict(id='tile', label='바닥 타일', hint='집 전체', **tile_opt),
        ], key=lambda o: o['amount']['perPyeong'])), qty=[], extras=[], n=sum(v['n'] for v in cfl.values())))
    REMOVED += [('바닥', '장판 3종(2.2t/2.7t/3.2t) · 강마루 4종(브랜드별)', '"장판 / 강마루 / 바닥 타일"'), ('바닥', '기존 마루 철거 포함(평당 3.5만)', '철거 "집 전체"에 포함')]

    # ── 16. 마감·청소 ── 항목 합
    clean_pp = []
    for e in E:
        for i in hits(e, r'청소', r'철거|보양'):
            if i['qty'] and i['up'] and i['unit'] in ('평', 'py') and 0.5e4 <= i['up'] * e['f'] <= 4e4:
                clean_pp.append(i['up'] * e['f'])
    cl = stat(r'청소', r'철거', None)
    paint_rate = round(sum(1 for e in FULL if e['g']['painting'] > 0) / len(FULL) * 100)
    PATTERNS.setdefault('finish', {})['coating'] = (r'.', None, ['painting'])
    PATTERNS['finish']['cleaning'] = cl['pat']
    fin_items = [x for x in [
        dict(id='coating', label='베란다 벽 코팅', hint='탄성코트', amount=amount(fit['painting']['fixed'], fit['painting']['perPyeong']), defaultOn=True, rate=paint_rate, p25=None, p75=None,
             source=src('fit', fit['painting']['n'], '도장(탄성코트) 합계를 평형에 맞춘 직선')),
        item('finish', 'protect', '보양', stat(r'보양|양생', None, None), '보양 줄 금액 중앙값'),
        dict(id='cleaning', label='입주청소', amount=amount(0, r_k(med(clean_pp))), defaultOn=True, rate=cl['rate'], p25=r_man(cl['p25']), p75=r_man(cl['p75']),
             source=src('real', len(clean_pp), '입주청소 줄의 평당 값 중앙값(%d줄). 청소 줄 금액은 중앙 %d만(%d건)' % (len(clean_pp), cl['med'] / MAN, cl['n']))),
        item('finish', 'permit', '동의서·허가 대행', stat(r'동의서|행위허가|입주민\s*동의', None, None), '동의서·행위허가 줄 금액 중앙값', kept=150000),
        item('finish', 'silicone', '실리콘 마감', stat(r'실리콘|코킹', None, None), '실리콘·코킹 줄 금액 중앙값', kept=350000),
        item('finish', 'ladder', '사다리차·양중', stat(r'사다리|양중|곤도라|스카이', None, None), '사다리차·양중 줄 금액 중앙값', kept=250000),
        item('finish', 'doorlock', '도어락 교체', stat(r'도어락|디지털\s*도어', None, None), '도어락 줄 금액 중앙값'),
        item('finish', 'handy', '마감 보수', stat(r'핸디|잡철|보수\s*작업', None, None), '핸디·마감 보수 줄 금액 중앙값', kept=300000, hint='핸디 작업'),
    ] if x]
    groups.append(dict(id='finish', label='마감·청소', icon='broom', adGroup='부대비용', defaultOn=dict(under10=True, ten20=True, over20=True), total=None, choice=None, qty=[], extras=fin_items, n=len(FULL)))
    REMOVED += [('도장 (탄성코트)', '3종(세라믹 1~2개소 70만 · 바이오세라믹 2개소 90만 · 5~6개소 105만)', '마감·청소의 "베란다 벽 코팅" 한 줄(평형에 맞춘 금액)'),
                ('부대비용', '엘리베이터 보양 15만 + 엘리베이터 사용료 15만', '"보양" 한 줄'), ('부대비용', '자재 양중 25만', '"사다리차·양중"'), ('부대비용', '식대 20만', '뺌 — 따로 적힌 견적 9%'), ('부대비용', '입주민 동의서 대행 15만', '"동의서·허가 대행"(실제 견적 중앙값)')]

    # ── 간접비(공과잡비·이윤 등) ──
    oh = med([(e['direct'] + e['oh']) / e['direct'] for e in CLEAN]) - 1
    oh_has = [e['oh'] / e['direct'] for e in CLEAN if e['oh'] > 0]
    sep = []
    for label, inc, exc in [('철거 폐기물 처리', r'폐기물|잔재', None), ('보양', r'보양|양생', None), ('입주청소', r'청소', r'철거'), ('실리콘 마감', r'실리콘|코킹', None), ('가스 배관', r'가스', None), ('동의서·허가 대행', r'동의서|행위허가', None)]:
        st = stat(inc, exc, None)
        sep.append(dict(label=label, rate=st['rate'], median=r_man(st['med']), n=st['n']))

    ac_rows = groups[5].pop('_ac')
    pl_check = groups[3].pop('_check')
    hapji = groups[13].pop('_hapji', None)
    for g in groups:
        for x in g['extras']:
            x.pop('locked', None)
    homes = len({e['aid'] for e in CLEAN})
    book = dict(
        meta=dict(version='3', builtAt=datetime.date.today().isoformat(), period=[min(e['date'] for e in E), max(e['date'] for e in E)],
                  counts=dict(posts=len({e['aid'] for e in E}), estimates=len(E), full=len(FULL), clean=len(CLEAN), cleanHomes=homes,
                              ask=sum(1 for e in E if e.get('ask')), askFull=sum(1 for e in FULL if e.get('ask'))),   # 물어보기 게시판에 올라온 견적서(전체 수에 들어 있다)
                  overheadRate=round(oh, 3), overheadNote='간접비 줄이 있는 견적 %d건(%d%%)의 가운데 값은 %.1f%%, 줄이 없으면 0으로 본 전체 가운데 값 %.1f%%' % (len(oh_has), round(len(oh_has) / len(CLEAN) * 100), med(oh_has) * 100, oh * 100),
                  rules=dict(minReal=MIN_REAL, minThin=MIN_THIN, defaultOnRate=DEFAULT_ON_RATE, minSkeleton=MIN_SKELETON), notes=NOTES, separateLines=sep),
        groups=groups, removed=[dict(old=a, option=b, to=c) for a, b, c in REMOVED], _patterns=PATTERNS)

    # ════════════ 사람이 읽는 표 ════════════
    KIND = dict(real='실제 견적 중앙값', fit='공정 합계에 맞춤', ratio='실제 견적 선택지 비율', kept='기존 단가 유지', table='업체 단가표')

    def fa(a):
        if a is None:
            return '—'
        parts = []
        if a.get('fixed'):
            parts.append('%s만' % format(a['fixed'] / MAN, ',.0f'))
        if a.get('perPyeong'):
            parts.append('평당 %.1f만' % (a['perPyeong'] / MAN))
        return ' + '.join(parts).replace('+ -', '− ') if parts else '0'

    def fs(s):
        if not s:
            return ''
        n = ('%d건' % s['n']) if s.get('n') is not None else ''
        return '%s%s%s — %s' % (KIND[s['kind']], (' ' + n) if n else '', ' (건수 적음)' if s.get('thin') else '', s['note'])
    L.append('# 단가표 후보 — %s 생성' % book['meta']['builtAt'])
    L.append('\n자료: 글 %d건, 견적서 %d장, 올수리 %d장, 통과 묶음 %d장(%d집), %s ~ %s. 금액은 부가세 별도.\n' % (book['meta']['counts']['posts'], len(E), len(FULL), len(CLEAN), homes, *book['meta']['period']))
    L.append('물어보기 게시판에 올라온 견적서 %d장(그중 올수리 %d장)이 위 수에 들어 있다.' % (book['meta']['counts']['ask'], book['meta']['counts']['askFull']))
    L.append('')
    L.append('공과잡비·이윤 등: 공사비의 %.1f%% (%s)\n' % (oh * 100, book['meta']['overheadNote']))
    L.append('세부 항목 기본 켜짐 기준: 그 공정 견적의 %d%% 이상에 따로 적힌 항목. 뼈대 금액 = 공정 중앙값 − 기본 켜짐 항목 합.\n' % DEFAULT_ON_RATE)
    for g in groups:
        L.append('\n## %s (`%s`)\n' % (g['label'], g['id']))
        head('구분', '이름', '값', '기본', '따로 적힌 비율', '줄 금액 하위25%~상위25%', '출처')
        if g.get('total'):
            t = g['total']
            line('기본 상태 금액(공정 중앙값)', '—', fa(t), '', '', '', fs(g.get('totalSource')))
            on = [x for x in g['extras'] if x['defaultOn']]
            sk = {py: ev(t, py) - sum((auto_q(x, py) if x.get('qty') else 1) * ev(x['amount'], py) for x in on) for py in (24, 34, 45)}
            line('뼈대 금액', '공정 중앙값 − 기본 켜짐 항목', '24평 %d만 · 34평 %d만 · 45평 %d만' % tuple(round(sk[p] / MAN) for p in (24, 34, 45)), '', '', '', '공정 합계에 맞춤')
        if g.get('choice'):
            for o in g['choice']['options']:
                val = '단가표(아래)' if g.get('table') else fa(o['amount']) if 'amount' in o else (('기본 상태 금액 × %.3f' % o['factor']) if 'factor' in o else ('기본 상태 금액 + ' + fa(o['add']) if (o.get('add') and (o['add']['fixed'] or o['add']['perPyeong'])) else '기본 상태 금액'))
                line('주요 선택: ' + g['choice']['label'], o['label'] + (' ★' if o['id'] == g['choice']['default'] else ''), val, '', '', '', fs(o.get('source')))
        for qd in g.get('qty', []):
            au = qd['auto']
            rule = ' / '.join((('%d평 이하 %s' % (s['upTo'], s['value'])) if 'upTo' in s else ('%s' % s['value'])) for s in au['steps'])
            line('수량: ' + qd['label'], rule + qd['unit'], '단가표(아래)' if g.get('table') else '한 %s당 %.0f만' % (qd['unit'], qd['unitPrice'] / MAN), '', '', '', fs(qd.get('source')))
        for x in g.get('extras', []):
            val = fa(x['amount'])
            if x.get('qty'):
                au = x['qty']['auto']
                rule = ' / '.join((('%d평 이하 %s' % (s['upTo'], s['value'])) if 'upTo' in s else ('%s' % s['value'])) for s in au['steps']) if 'steps' in au else '%.1f + %.2f × 평' % (au['fixed'], au['perPyeong'])
                if x.get('amountByChoice'):
                    val = ' / '.join('%s %d만' % (k, v['fixed'] / MAN) for k, v in x['amountByChoice'].items())
                val = '한 %s당 %s · 수량 %s' % (x['qty']['unit'], val if x.get('amountByChoice') else ('%.1f만' % (x['amount']['fixed'] / MAN)), rule)
            rng = ('%d~%d만' % (x['p25'] / MAN, x['p75'] / MAN)) if x.get('p25') is not None else ''
            line('세부 항목', x['label'], val, '켜짐' if x['defaultOn'] else '꺼짐', '%d%%' % x['rate'], rng, fs(x.get('source')))
        if g.get('table'):
            L.append('')
            L.append('단가표(만원, 부가세 별도): ' + g['table']['basis'])
            L.append('')
            ops = [o['id'] for o in g['choice']['options']]
            head('평형', '실내기', *[o['label'] for o in g['choice']['options']])
            for band in sorted({r.get('upTo', 999) for r in g['table']['rows']}):
                for u in range(2, 8):
                    cells = []
                    for oid in ops:
                        r = [r for r in g['table']['rows'] if r['choice'] == oid and r['units'] == u and r.get('upTo', 999) in (band, 999) and (r.get('upTo') is None or r['upTo'] == band)]
                        cells.append(('%d (%s)' % (r[0]['price'] / MAN, r[0]['spec'].replace('실외기 ', ''))) if r else '—')
                    if any(c != '—' for c in cells):
                        line('%s' % ('%d평 이하' % band if band != 999 else '그 위'), '%d대' % u, *cells)
    L.append('\n## 방식을 조정한 곳\n')
    for nline in (NOTES or ['없음']):
        L.append('- ' + nline)
    L.append('- 배관·설비(항목 합): 기본 켜짐 항목 합 %d만, 설비 합계 중앙 %d만(%d건)' % (pl_check['value'] / MAN, pl_check['median'] / MAN, pl_check['n']))
    L.append('- 발코니 확장(항목 합): 거실 확장만 기본 켜짐(방 확장 따로 적힌 비율이 더 높지만, 거실 하나만 켠 금액이 확장 합계 중앙과 가장 가까움). 방 확장은 켜면 1곳부터')
    L.append('\n## 예전 옵션이 어디로 갔나\n')
    head('예전 공정', '예전 옵션', '새 자리')
    for a, b, c in REMOVED:
        line(a, b, c)
    book['_aircon_rows'] = ac_rows
    return book, L


# 바닥 타일 항목 줄 고르기(15. 바닥)
FT_TILE = re.compile(r'타일|포세린|포쉐린|폴리싱', re.I)
FT_FLOOR = re.compile(r'바닥|거실|안방|작은\s*방|침실', re.I)
FT_ROOM = re.compile(r'거실|주방|안방|작은\s*방|침실')
FT_BIG = re.compile(r'600|800|1200|포세린|포쉐린|폴리싱')
FT_EXC = re.compile(r'현관|전실|베란다|발코니|욕실|화장실|세탁|다용도|보일러|테라스|보조\s*주방|미드웨이|싱크|후면|벽|아트월|줄눈|철거|샌딩|마루|데코|맨홀|슬림등|상판|폼세라믹|압착|드라이픽스|본드|방수|장판|타일무늬', re.I)
FT_M2 = ('㎡', 'm2', 'm²', '헤베')

# ════════════ 시스템 에어컨 — 업체 단가표 2종(운영자가 준 자료, 2026-12-22) ════════════
# 원본 그림: docs/견적계산기_재설계_20261222/구현/에어컨_기준자료/ (업체 이름·전화번호는 옮기지 않는다)
# 금액 단위 만원, 부가세 별도. 기준 시점은 파일 날짜뿐(자료 A 2026-06-24, 자료 B 모름).
# 자료 A: (실외기 마력, 평형 표시, 실내기 대수, LG 프리미엄, 삼성 일반형, 삼성 인피니티)
AC_TABLE_A = [
    ('2.5HP', '20평대', 2, 365, 340, 385),
    ('2.5HP', '', 3, 455, 410, 476),
    ('3HP', '', 2, 390, 355, 400),
    ('4HP', '', 2, 410, 370, 415),
    ('3HP', '', 3, 485, 415, 481),
    ('3HP', '', 4, 565, 500, 588),
    ('4HP', '', 3, 505, 440, 510),
    ('4HP', '', 4, 585, 525, 613),
    ('4HP', '25평형', 4, 595, 535, 623),
    ('5HP', '30~40평', 4, 650, 585, 670),
    ('5HP', '30~40평', 5, 725, 635, 745),
    ('6HP', '40평대', 5, 790, 695, 805),
    ('6HP', '40평대', 6, 895, 795, 925),
]
# 자료 B(삼성 무풍, 와이파이 내장형): 실내기 대수 → (실외기 마력, 금액)
AC_TABLE_B = {2: ('2.5HP', 350), 3: ('3HP', 440), 4: ('4HP', 540), 5: ('5HP', 680), 6: ('6HP', 820), 7: ('6HP', 880)}
# 같은 대수에 줄이 여러 개인 자료 A: 평형대별로 쓸 줄(실외기 마력, 평형 표시). upTo 평 이하, 마지막(None)은 그 위 전부.
#   거실 실내기 크기가 평형 따라 커진다(20평대 13평형 → 30평대 15~18평형 → 40평대 18평형)는 자료 A의 실내기 구성을 따랐다.
#   안 쓰는 줄: 2.5HP 3대(실내기 6·6·6), 3HP 4대(6·6·6·6), 4HP 4대(8·8·6·6) — 거실 실내기가 작은 구성이라 아파트 기본값으로 쓰지 않는다.
AC_PICK = [
    (29, {2: ('2.5HP', '20평대'), 3: ('3HP', ''), 4: ('4HP', '25평형'), 5: ('5HP', '30~40평'), 6: ('6HP', '40평대')}),
    (39, {2: ('3HP', ''), 3: ('4HP', ''), 4: ('5HP', '30~40평'), 5: ('5HP', '30~40평'), 6: ('6HP', '40평대')}),
    (None, {2: ('4HP', ''), 3: ('4HP', ''), 4: ('5HP', '30~40평'), 5: ('6HP', '40평대'), 6: ('6HP', '40평대')}),
]
# 평형별 기본 대수: 19평 이하 2대 / 20~23평 3대 / 24~39평 4대(자료 A "25평형"·"30~40평" 4대 줄, 수집 견적 30평대 4대가 11/14) / 40평 이상 5대(자료 A "40평대" 5·6대 줄)
AC_DEFAULT_UNITS = [dict(upTo=19, value=2), dict(upTo=23, value=3), dict(upTo=39, value=4), dict(value=5)]
# 제품군: 30평대 4대(가장 흔한 경우) 금액이 싼 것부터. 기본 = 삼성 일반형(34평 4대 585만 — 수집 견적 30평대 중앙 591만과 가장 가깝다)
AC_OPTIONS = [
    ('samsung_mupung', '삼성 무풍', '와이파이 내장형', '자료 B(삼성 무풍) 대수별 금액'),
    ('samsung_std', '삼성 일반형', None, '자료 A 삼성 일반형 열'),
    ('lg_premium', 'LG 프리미엄', None, '자료 A LG 프리미엄 열'),
    ('samsung_infinity', '삼성 인피니티', None, '자료 A 삼성 인피니티 열'),
]
AC_SOURCE_NOTE = '업체 단가표 2종(자료 A: LG 프리미엄·삼성 일반형·삼성 인피니티, 2026-06-24 파일 / 자료 B: 삼성 무풍, 날짜 모름). 제품과 기본 설치 가격, 부가세·실외기 전원선 별도'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', required=True, help='견적 판독 자료의 data 폴더(extracted 가 들어 있는 곳)')
    ap.add_argument('--apply', action='store_true', help='후보를 src/data/calc-v2/pricebook.json 으로 복사')
    args = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    book, L = build(load(args.data))
    for k in [k for k in book if k.startswith('_')]:
        if k == '_aircon_rows':
            json.dump(book[k], open(os.path.join(OUT, 'aircon_rows.json'), 'w', encoding='utf-8'))
        book.pop(k)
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
