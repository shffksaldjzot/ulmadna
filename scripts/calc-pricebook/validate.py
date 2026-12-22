# -*- coding: utf-8 -*-
"""
홈 견적 계산기 단가표(v2) 검증 — 실제 계산기 코드로 견적을 나눠서 확인한다

[하는 일]
  견적을 글(집) 단위로 다섯 묶음으로 나눠, 네 묶음으로 단가표를 만들고(build_pricebook.build)
  남은 한 묶음의 견적을 **실제 계산 엔진 코드**(predict.cjs 가 src/lib/calc-v2/engine.ts 를 그대로 실행)로 계산해
  실제 견적 금액과 비교한다. 이것을 여러 번 반복한다.

  검증 A(공정을 알 때)  : 견적서에 들어 있는 공정만 켜고 기본 상태(세부 항목 기본 켜짐·꺼짐 그대로)로 계산 → 그 공정들의 실제 공사비 합과 비교
  검증 C(적힌 대로 켬)  : 검증 A에서, 견적서에 따로 적힌 세부 항목을 그대로 반영한 상태
                          C1 = 꺼져 있던 항목 중 견적서에 적힌 것만 더 켬 / C2 = 켜져 있던 항목 중 견적서에 안 적힌 것도 끔(적힌 대로 전부)
  검증 B(첫 화면)        : 평형만 알고(기본 켜짐 묶음 전부) 견적서 맨 아래 합계와 비교
  검증 B2(평형+창호 여부): 창호(샷시)를 하는지만 추가로 알 때. 결과 화면의 범위 띠 배율은 여기서 나온다
  "지금 대비"            : 같은 견적을 예전 계산기 코드(src/lib/calculator.ts)로 계산한 값

[쓰는 법]
  python scripts/calc-pricebook/validate.py --data <견적 판독 자료의 data 폴더>            → out/validation.md, out/validation.candidate.json
  python scripts/calc-pricebook/validate.py --data <...> --apply                             → src/data/calc-v2/validation.json 으로 복사(사람이 표를 확인한 뒤)

작성: 2026년 12월 22일
"""
import argparse
import json
import os
import shutil
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from estimates_lib import load, is_clean, q, med, theil, hits  # noqa: E402
from build_pricebook import build  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(HERE, 'out')
MAN = 10000

# 견적서 공정 → 새 계산기 묶음(같은 범위끼리 견주기 위한 대응)
NEW_MAP = {
    'demolition': ['demolition'], 'window': ['window'], 'bathroom': ['bathroom', 'tile'], 'furniture': ['kitchen', 'storage'],
    'woodwork': ['woodwork'], 'wallpaper': ['wallpaper'], 'flooring': ['flooring'], 'electrical': ['electrical'], 'film': ['film'],
    'middledoor': ['middledoor'], 'plumbing': ['plumbing'], 'aircon': ['aircon'], 'expansion': ['expansion'],
    'painting': ['__coating__'], 'misc': ['__finishmisc__'],   # 마감·청소 묶음은 도장(코팅)과 마감·기타(보양·청소)로 갈라 본다
}
# 견적서 공정 → 예전 계산기 공정
OLD_MAP = {
    'demolition': ['demolition'], 'window': ['window'], 'bathroom': ['bathroom', 'tile'], 'furniture': ['kitchen', 'furniture'],
    'woodwork': ['door', 'molding'], 'wallpaper': ['wallpaper'], 'flooring': ['flooring'], 'electrical': ['electrical', 'lighting'], 'film': ['film'],
    'middledoor': ['entrance_door'], 'plumbing': ['plumbing'], 'aircon': ['aircon'], 'expansion': ['expansion'], 'painting': ['painting'], 'misc': ['misc'],
}
REAL = list(NEW_MAP.keys())
# 평형만 고른 직후(연식 20년 이상) 켜지는 범위를 견적서 공정 이름으로 적은 것
DEFAULT_REAL = ['demolition', 'window', 'bathroom', 'furniture', 'woodwork', 'wallpaper', 'flooring', 'electrical', 'film', 'middledoor', 'plumbing', 'painting', 'misc']


def predict(book):
    """단가표 하나로 실제 엔진 코드를 돌려 평형별 금액 표를 받는다"""
    os.makedirs(OUT, exist_ok=True)
    bp = os.path.join(OUT, '_fold_book.json')
    pp = os.path.join(OUT, '_fold_predict.json')
    json.dump(book, open(bp, 'w', encoding='utf-8'), ensure_ascii=False)
    subprocess.run(['node', os.path.join(HERE, 'predict.cjs'), '--book', bp, '--out', pp], check=True, cwd=ROOT)
    return json.load(open(pp, encoding='utf-8'))


def new_amt(T, py, real):
    row = T['byArea'][str(int(round(min(60, max(15, py)))))]
    s = 0
    for g in NEW_MAP[real]:
        s += row['finishCoating'] if g == '__coating__' else (row['finishMisc'] if g == '__finishmisc__' else row['new'].get(g, 0))
    return s


def rider_amt(T, py):
    """배관·설비에 든 "욕실 방수": 견적서에 설비 줄이 하나도 없으면(방수가 욕실 금액 안에 든 견적) 욕실 쪽에 얹어 견준다 — 계산기도 설비를 끄면 그렇게 한다"""
    row = T['byArea'][str(int(round(min(60, max(15, py)))))]
    return sum(x['amount'] for x in row['extras'].get('plumbing', {}).values() if x['ridesWith'] == 'bathroom' and x['on'])


def predict_known(T, e):
    """검증 A: 견적서에 들어 있는 공정만 켠 기본 상태 금액"""
    ks = present(e)
    s = sum(new_amt(T, e['py'], k) for k in ks)
    if 'bathroom' in ks and 'plumbing' not in ks:
        s += rider_amt(T, e['py'])
    elif 'plumbing' in ks and 'bathroom' not in ks:
        s -= rider_amt(T, e['py'])      # 욕실이 없으면 계산기는 욕실 방수를 계산하지 않는다
    return s


def as_written_adj(T, e, patterns):
    """검증 C: 견적서에 따로 적힌 세부 항목 기준으로 더하고 뺄 금액 (꺼짐 항목 중 적힌 것 합, 켜짐 항목 중 안 적힌 것 합)"""
    row = T['byArea'][str(int(round(min(60, max(15, e['py'])))))]
    ks = present(e)
    add = sub = 0
    for k in ks:
        for gid in NEW_MAP[k]:
            if gid == '__coating__':
                continue            # 베란다 벽 코팅은 도장 공정이 있는지로 이미 갈렸다
            real_gid = 'finish' if gid == '__finishmisc__' else gid
            for xid, pat in (patterns.get(real_gid) or {}).items():
                x = row['extras'].get(real_gid, {}).get(xid)
                if not x or (real_gid == 'finish' and xid == 'coating'):
                    continue
                if x['ridesWith'] and x['ridesWith'] not in [g for kk in ks for g in NEW_MAP[kk]]:
                    continue
                inc, exc, procs = pat
                there = any((i['amt'] or 0) > 0 for i in hits(e, inc, exc, procs))
                if there and not x['on']:
                    add += x['amount']
                elif not there and x['on']:
                    sub += x['amount']
    return add, sub


def old_amt(T, py, real):
    row = T['byArea'][str(int(round(min(60, max(15, py)))))]
    return sum(row['old'].get(g, 0) for g in OLD_MAP[real])


def present(e):
    return [k for k in REAL if e['g'][k] > 0]


def present0(e):
    """견적서가 적은 공정 그대로(줄을 다시 묶기 전) — 예전 계산기와 견줄 때"""
    return [k for k in REAL if e['g0'][k] > 0]


def metrics(pairs):
    err = np.array([(p - a) / a for p, a in pairs])
    gap = np.array([a - p for p, a in pairs])
    return dict(n=len(pairs), medianError=float(np.median(np.abs(err)) * 100), bias=float(np.median(err) * 100),
                within20=float(np.mean(np.abs(err) <= .2) * 100), under20=float(np.mean(err <= -.2) * 100), over20=float(np.mean(err >= .2) * 100),
                short1000=float(np.mean(gap >= 1000 * MAN) * 100), err90=float(np.percentile(np.abs(err), 90) * 100))


def avg(lst):
    return {k: float(np.mean([m[k] for m in lst])) for k in lst[0]}


def band(py):
    return '10평대' if py < 20 else '20평대' if py < 30 else '30평대' if py < 40 else '40평대' if py < 50 else '50평대+'


def win_full(e):
    """창호 전체 교체로 보이는 견적인가(평당 20만원 이상)"""
    return e['g']['window'] / e['py'] >= 20e4


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', required=True)
    ap.add_argument('--reps', type=int, default=3, help='다섯 묶음 나누기를 몇 번 반복할지')
    ap.add_argument('--apply', action='store_true')
    ap.add_argument('--rules', default='new', help="견적 읽기 규칙: new(지금) / old(2026-12-22 이전 — 견줘 보기용, --apply 와 같이 쓰지 않는다)")
    args = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)

    E = load(args.data, rules=args.rules)
    CLEAN = [e for e in E if is_clean(e)]
    FP = [e for e in E if e['full'] and e['py'] and 15 <= e['py'] <= 60 and e['direct'] > 0]
    aids = sorted({e['aid'] for e in FP})

    A_new, A_old, B1, B2, B_old_screen, B_old_sub, B_line = [], [], [], [], [], [], []
    C1, C2 = [], []
    A_band = {}
    cov = dict(in50=[], in80=[], below80=[], above80=[])
    for rep in range(args.reps):
        rs = np.random.RandomState(700 + rep)
        perm = rs.permutation(len(aids))
        fold = {aids[i]: j % 5 for j, i in enumerate(perm)}
        pa_new, pa_old, pb1, pb2, pbs, pbsub, pbl = [], [], [], [], [], [], []
        pc1, pc2 = [], []
        pband = {}
        cv = {k: [] for k in cov}
        for f in range(5):
            test_aids = {a for a in aids if fold[a] == f}
            train = [e for e in E if e['aid'] not in test_aids]
            book, _ = build(train)
            patterns = book.pop('_patterns')
            book.pop('_aircon_rows', None)
            T = predict(book)
            oh = 1 + book['meta']['overheadRate']
            tr_fp = [e for e in train if e['full'] and e['py'] and 15 <= e['py'] <= 60 and e['direct'] > 0]

            def first(e, window_known):
                keys = DEFAULT_REAL if (not window_known or win_full(e)) else [k for k in DEFAULT_REAL if k != 'window']
                return sum(new_amt(T, e['py'], k) for k in keys) * oh
            ratios = [e['base'] / first(e, True) for e in tr_fp]            # 범위 배율은 보정 쪽 견적으로만 만든다
            bq = {p: q(ratios, p) for p in (.1, .25, .75, .9)}
            la, lb = theil([e['py'] for e in tr_fp], [e['base'] for e in tr_fp])
            for e in FP:
                if e['aid'] not in test_aids:
                    continue
                # B: 첫 화면(평형만) / 평형+창호 여부
                p1, p2 = first(e, False), first(e, True)
                row = T['byArea'][str(int(round(min(60, max(15, e['py'])))))]
                pb1.append((p1, e['base']))
                pb2.append((p2, e['base']))
                pbs.append((row['oldScreen'], e['base']))
                pbsub.append((row['oldSubtotal'], e['base']))
                pbl.append((la + lb * e['py'], e['base']))
                cv['in50'].append(p2 * bq[.25] <= e['base'] <= p2 * bq[.75])
                cv['in80'].append(p2 * bq[.1] <= e['base'] <= p2 * bq[.9])
                cv['below80'].append(e['base'] < p2 * bq[.1])
                cv['above80'].append(e['base'] > p2 * bq[.9])
                # A: 공정을 알 때(통과 묶음만)
                if is_clean(e):
                    pn = predict_known(T, e)
                    po = sum(old_amt(T, e['py'], k) for k in present0(e))
                    add, sub = as_written_adj(T, e, patterns)
                    pc1.append((pn + add, e['direct']))
                    pc2.append((max(1, pn + add - sub), e['direct']))
                    pa_new.append((pn, e['direct']))
                    pa_old.append((po, e['direct']))
                    pband.setdefault(band(e['py']), dict(new=[], old=[]))
                    pband[band(e['py'])]['new'].append((pn, e['direct']))
                    pband[band(e['py'])]['old'].append((po, e['direct']))
        A_new.append(metrics(pa_new)); A_old.append(metrics(pa_old))
        C1.append(metrics(pc1)); C2.append(metrics(pc2))
        B1.append(metrics(pb1)); B2.append(metrics(pb2)); B_old_screen.append(metrics(pbs)); B_old_sub.append(metrics(pbsub)); B_line.append(metrics(pbl))
        for b, d in pband.items():
            A_band.setdefault(b, dict(new=[], old=[]))
            A_band[b]['new'].append(metrics(d['new'])); A_band[b]['old'].append(metrics(d['old']))
        for k in cov:
            cov[k].append(float(np.mean(cv[k]) * 100))
        print('반복 %d/%d 끝' % (rep + 1, args.reps), flush=True)

    an, ao, b1, b2, bs, bsub, bl = avg(A_new), avg(A_old), avg(B1), avg(B2), avg(B_old_screen), avg(B_old_sub), avg(B_line)
    c1, c2 = avg(C1), avg(C2)

    # 화면에 쓸 범위 배율: 전체 자료로 만든 단가표(지금 반영된 것)에서 평형+창호 여부 상태의 실제÷계산값 분포
    book_all = json.load(open(os.path.join(ROOT, 'src', 'data', 'calc-v2', 'pricebook.json'), encoding='utf-8'))
    T_all = predict(book_all)
    oh_all = 1 + book_all['meta']['overheadRate']
    ratios = []
    for e in FP:
        keys = DEFAULT_REAL if win_full(e) else [k for k in DEFAULT_REAL if k != 'window']
        ratios.append(e['base'] / (sum(new_amt(T_all, e['py'], k) for k in keys) * oh_all))
    FULL = [e for e in E if e['full']]
    bands = {}
    for e in FULL:
        if e['py']:
            bands[band(e['py'])] = bands.get(band(e['py']), 0) + 1

    out = dict(
        builtAt=book_all['meta']['builtAt'],
        known=dict(n=len(CLEAN), homes=len({e['aid'] for e in CLEAN}), medianError=round(an['medianError'], 1), bias=round(an['bias'], 1), under20=round(an['under20'], 1), over20=round(an['over20'], 1)),
        before=dict(medianError=round(ao['medianError'], 1), bias=round(ao['bias'], 1), under20=round(ao['under20'], 1), over20=round(ao['over20'], 1)),
        first=dict(n=len(FP), medianError=round(b2['medianError'], 1), bias=round(b2['bias'], 1)),
        asWritten=dict(addOnly=dict(medianError=round(c1['medianError'], 1), bias=round(c1['bias'], 1)), both=dict(medianError=round(c2['medianError'], 1), bias=round(c2['bias'], 1))),
        range=dict(p10=round(q(ratios, .1), 2), p25=round(q(ratios, .25), 2), p75=round(q(ratios, .75), 2), p90=round(q(ratios, .9), 2),
                   inside50=round(float(np.mean(cov['in50']))), inside80=round(float(np.mean(cov['in80'])))),
        bands=bands)
    json.dump(out, open(os.path.join(OUT, 'validation.candidate.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    # ── 사람이 읽는 표 ──
    L = []
    w = L.append

    def row(*c):
        w('| ' + ' | '.join(str(x) for x in c) + ' |')

    def head(*c):
        row(*c)
        row(*['---'] * len(c))
    P = lambda v: '%.1f%%' % v          # noqa: E731
    S = lambda v: '%+.1f%%' % v         # noqa: E731
    w('# 검증표 — 구현 뒤(실제 계산기 코드로 다시 잼)')
    w('')
    w('- 만든 날: %s · 단가표 기준일 %s' % (book_all['meta']['builtAt'], book_all['meta']['builtAt']))
    w('- 방법: 견적을 글(집) 단위로 다섯 묶음으로 나눠, 네 묶음으로 단가표를 만들고 남은 한 묶음을 **실제 계산 엔진 코드**로 계산해 견줌. %d번 반복한 평균.' % args.reps)
    w('- "예전 계산기"는 같은 견적을 예전 코드(src/lib/calculator.ts, 중급, 연식 계수 1.0)로 계산한 값.')
    w('- 자료: 견적서 %d장(물어보기 게시판 견적 %d장 포함) · 올수리 %d장 · 통과 묶음 %d장.' % (len(E), sum(1 for e in E if e['ask']), sum(1 for e in E if e['full']), len(CLEAN)))
    w('- 치우침 = (계산값 − 실제) ÷ 실제 의 가운데 값. 음수면 낮게 잡는다는 뜻.')
    w('')
    w('## 1. 공정을 알 때 — 견적서에 들어 있는 공정만 켜고 계산 (통과 묶음 %d장 · %d집)' % (len(CLEAN), out['known']['homes']))
    w('')
    head('지표', '예전 계산기', '새 계산기')
    for k, nm in [('medianError', '중앙 오차'), ('bias', '치우침'), ('within20', '±20% 안'), ('under20', '실제보다 20% 넘게 낮게 계산'), ('over20', '20% 넘게 높게 계산'), ('short1000', '1,000만원 넘게 모자람'), ('err90', '오차 90% 지점')]:
        f = S if k == 'bias' else P
        row(nm, f(ao[k]), f(an[k]))
    w('')
    w('### 세부 항목을 견적서에 적힌 대로 켠 상태 (같은 견적 %d장)' % len(CLEAN))
    w('')
    head('상태', '중앙 오차', '치우침', '±20% 안', '20% 넘게 낮게', '20% 넘게 높게')
    for nm, m in [('기본 상태(세부 항목 기본값 그대로)', an), ('꺼져 있던 항목 중 견적서에 적힌 것만 더 켬', c1), ('켜져 있던 항목 중 견적서에 안 적힌 것도 끔(적힌 대로 전부)', c2)]:
        row(nm, P(m['medianError']), S(m['bias']), P(m['within20']), P(m['under20']), P(m['over20']))
    w('')
    w('읽는 법: 견적서에 "따로 적히지 않은" 항목은 안 한 것이 아니라 다른 줄 금액에 들어 있는 경우가 많다. 그래서 적힌 대로 끄면 낮게, 적힌 것만 더 켜면 높게 치우친다 — 기본 상태 금액(공정 중앙값)이 이미 그 항목들을 평균만큼 담고 있기 때문이다.')
    w('')
    w('### 평형대별')
    w('')
    head('평형대', '견적 수', '예전: 중앙 오차', '예전: 치우침', '새: 중앙 오차', '새: 치우침')
    for b in ['10평대', '20평대', '30평대', '40평대', '50평대+']:
        if b in A_band:
            o_, n_ = avg(A_band[b]['old']), avg(A_band[b]['new'])
            row(b, sum(1 for e in CLEAN if band(e['py']) == b), P(o_['medianError']), S(o_['bias']), P(n_['medianError']), S(n_['bias']))
    w('')
    w('## 2. 첫 화면 — 평형만 알고 견적서 맨 아래 합계를 맞히기 (올수리·평형 아는 견적 %d장, 거르지 않음)' % len(FP))
    w('')
    head('방법', '중앙 오차', '치우침', '±20% 안', '20% 넘게 낮게', '20% 넘게 높게', '1,000만원 넘게 모자람')
    for nm, m in [('예전 화면 숫자(이윤 5% + 예비비 10% 포함)', bs), ('예전 공사비만', bsub), ('새 계산기(기본 켜짐 전부 + 공과잡비·이윤 등)', b1), ('새 계산기 + 창호 여부를 앎', b2), ('참고: 평형만 쓴 직선', bl)]:
        row(nm, P(m['medianError']), S(m['bias']), P(m['within20']), P(m['under20']), P(m['over20']), P(m['short1000']))
    w('')
    w('## 3. 결과 화면의 범위 띠')
    w('')
    w('평형과 창호 여부를 아는 상태에서 실제 합계 ÷ 계산값 의 분포(견적 %d장).' % len(FP))
    w('')
    head('무엇', '값')
    row('가운데 절반이 든 범위(25%~75% 지점)', '계산값 × %.2f ~ %.2f' % (out['range']['p25'], out['range']['p75']))
    row('약 80%가 든 범위(10%~90% 지점)', '계산값 × %.2f ~ %.2f' % (out['range']['p10'], out['range']['p90']))
    row('나눠서 확인했을 때 절반 범위에 든 견적', '%d%%' % out['range']['inside50'])
    row('나눠서 확인했을 때 80% 범위에 든 견적', '%d%% (범위보다 낮음 %d%% · 높음 %d%%)' % (out['range']['inside80'], round(float(np.mean(cov['below80']))), round(float(np.mean(cov['above80'])))))
    w('')
    w('## 4. 대표 평형의 전/후 금액 (평형만 고른 직후, 연식 20년 이상, 만원)')
    w('')
    head('평형', '예전 공사비', '예전 화면 숫자(이윤 5%·예비비 10% 포함)', '새 공사비', '새 예상 금액(부가세 별도)', '부가세 포함 예상액')
    for a in (24, 34, 45):
        r = T_all['byArea'][str(a)]
        row('%d평' % a, format(round(r['oldSubtotal'] / MAN), ','), format(round(r['oldScreen'] / MAN), ','), format(round(r['firstSubtotal'] / MAN), ','), format(round(r['firstTotal'] / MAN), ','), format(round(r['firstWithVat'] / MAN), ','))
    w('')
    w('## 5. 묶음별 — 34평 기본 상태 금액과 실제 30평대 견적 (만원)')
    w('')
    w('실제 금액은 줄을 다시 묶은 뒤 기준(욕실 방수·조적 → 배관·설비, 목공 칸의 중문 → 현관 중문, 터닝도어·단열 줄 → 방문·목공).')
    w('')
    head('묶음(견적서 공정 기준)', '실제 30평대 중앙(건수)', '예전 계산기', '새 계산기(기본 상태)', '새: 전부 끔·싼 선택 ~ 전부 켬·비싼 선택')
    NAMES = dict(demolition='철거', window='창호(샷시)', bathroom='욕실 + 타일', furniture='주방 + 수납가구', woodwork='방문·목공', wallpaper='도배', flooring='바닥', electrical='전기·조명', film='필름',
                 middledoor='현관 중문', plumbing='배관·설비', aircon='시스템 에어컨', expansion='발코니 확장', painting='베란다 벽 코팅(마감·청소 안)', misc='보양·입주청소(마감·청소 안)')
    F30 = [e for e in FULL if e['py'] and 30 <= e['py'] < 40]
    for k in REAL:
        v = [e['g'][k] for e in F30 if e['g'][k] > 0]
        r34 = T_all['byArea']['34']
        lo = sum(r34['newMin'].get(g, 0) for g in NEW_MAP[k] if not g.startswith('__'))
        hi = sum(r34['newMax'].get(g, 0) for g in NEW_MAP[k] if not g.startswith('__'))
        row(NAMES[k], '%s (%d건)' % (format(round(med(v) / MAN), ','), len(v)), format(round(old_amt(T_all, 34, k) / MAN), ','), format(round(new_amt(T_all, 34, k) / MAN), ','),
            ('%s ~ %s' % (format(round(lo / MAN), ','), format(round(hi / MAN), ','))) if hi else '마감·청소 묶음 전체 0 ~ %s' % format(round(r34['newMax']['finish'] / MAN), ','))
    text = chr(10).join(L) + chr(10)
    open(os.path.join(OUT, 'validation.md'), 'w', encoding='utf-8').write(text)
    print(text)
    for f in ('_fold_book.json', '_fold_predict.json'):
        try:
            os.remove(os.path.join(OUT, f))
        except OSError:
            pass
    if args.apply:
        dst = os.path.join(ROOT, 'src', 'data', 'calc-v2', 'validation.json')
        shutil.copyfile(os.path.join(OUT, 'validation.candidate.json'), dst)
        print('[반영] ' + dst)


if __name__ == '__main__':
    main()
