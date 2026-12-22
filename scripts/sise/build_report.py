# -*- coding: utf-8 -*-
"""
"내 견적서 비교" 리포트 자료 생성기 — 실제 견적서 판독 자료 → 리포트용 자료 2개

[무엇을 만드나]
  1) src/data/sise/report-rates.json
     집 전체 공사 견적에서 "따로 적힌 줄"의 비율(보양·입주청소·폐기물·방수·공과잡비 등)을 평형대별로.
     리포트의 "따로 안 적힌 항목" 칸이 쓴다. 공정별 금액 분포는 시세 자료(sise.json)를 그대로 쓴다.
     표본 30건 미만인 평형대는 넣지 않는다.
  2) src/lib/ask/report/__fixtures__/ask-inputs.json  (시험 자료)
     물어보기 게시판에 올라와 이미 판독된 견적(ask-*.json)을 리포트 입력 모양으로 줄인 것 +
     이 생성기(파이썬 규칙)가 계산한 품목별 금액·따로 적힘 여부. 사이트의 리포트 계산(TS)이
     시세 생성기와 같은 규칙으로 금액을 뽑는지 시험이 이 값과 견준다.
     담는 것: 평형·공사 범위·견적 유형·부가세 표기·합계 금액·줄(공정 코드, 줄 이름, 금액)만.
     담지 않는 것: 전사문·사진 경로·글 주소·집 메모·업체명 칸.

[집계 규칙] build_sise.py · estimates_lib.py 와 같다(같은 모듈을 불러 쓴다).

[쓰는 법]
  python scripts/sise/build_report.py --data <견적 판독 자료의 data 폴더>          → out/ 에 후보
  python scripts/sise/build_report.py --data <...> --apply                          → src/data/sise/, 시험 자료에 반영

작성: 2026년 12월 22일
"""
import argparse
import datetime
import glob
import json
import os
import re
import shutil
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from estimates_lib import load, supply_pyeong  # noqa: E402
import build_sise as S  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(HERE, 'out')
MIN_N = 30

# 집 전체 공사 견적에서 "따로 적힌 줄" — 리포트의 "따로 안 적힌 항목"(사이트 rules.ts EXTRA_LINES 와 같은 낱말)
EXTRA = [
    ('protect', '보양', r'보양'),
    ('cleaning', '입주 청소', r'청소'),
    ('waste', '폐기물 처리', r'폐기물|잔재|반출|폐자재'),
    ('waterproof', '방수', r'방수'),
    ('overhead', '공과잡비·현장 관리', r'공과|잡비|관리비|현장\s*관리|기업\s*이윤|이윤'),
    ('silicone', '실리콘·코킹', r'실리콘|코킹'),
]


def has_extra(e, pat):
    return any((i['amt'] or 0) > 0 and re.search(pat, i['name']) for i in e['items'])


def rates(E):
    full = [e for e in E if e['full'] and e['py'] and 15 <= e['py'] <= 60]
    out = {}
    for bid, _, lo, hi in S.BANDS:
        rs = [e for e in full if lo <= e['py'] < hi]
        if len(rs) < MIN_N:
            continue
        out[bid] = dict(n=len(rs), lines=[dict(key=k, label=lb, rate=round(sum(1 for e in rs if has_extra(e, p)) / len(rs) * 100)) for k, lb, p in EXTRA])
    return out


def item_amounts(e):
    """품목별 금액(원, 부가세 별도) — build_sise 와 같은 줄 고르기. 창호는 평당 20만원 미만이면 None(전체 교체로 안 봄)"""
    res = {}
    for it in S.ITEMS:
        if it['lines'] is None:
            continue
        a = S.amt(e, it['lines'](e))
        if a <= 0:
            continue
        if it.get('keep') and not (e['py'] and it['keep'](e, a)):
            res[it['id']] = None
            continue
        res[it['id']] = round(a)
    return res


def includes_of(e):
    return {it['id']: {lb: bool(fn(e)) for lb, fn in it['includes']} for it in S.ITEMS}


def fixtures(data_dir, E):
    """물어보기 견적(ask-*)만 시험 자료로"""
    by = {(e['aid'], e['est']): e for e in E if e['ask']}
    out = []
    for f in sorted(glob.glob(os.path.join(data_dir, 'extracted', '*', 'ask-*.json'))):
        d = json.load(open(f, encoding='utf-8'))
        aid = str(d['articleId'])
        h = d.get('home') or {}
        py, _ = supply_pyeong(h, '', '')
        for i, est in enumerate(d.get('estimates') or []):
            e = by.get((aid, i))
            if e is None:
                continue  # 겹쳐 올라와 한 번만 센 견적
            lines = [dict(p=it.get('process') or 'other', n=((it.get('rawName') or '') + ' ' + (it.get('stdName') or '')), a=it.get('amount'))
                     for it in est.get('items') or []]
            out.append(dict(
                id='%s#%d' % (aid, i),
                input=dict(pyeong=py, scope=h.get('scope'), estimateType=est.get('estimateType'), vatMode=est.get('vatMode'),
                           subtotal=est.get('subtotal'), total=est.get('total'), lines=lines),
                expect=dict(full=bool(e['full']), base=round(e['base']) if e['base'] else None, f=e['f'],
                            amounts=item_amounts(e), includes=includes_of(e),
                            extra={k: has_extra(e, p) for k, _, p in EXTRA}),
            ))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', required=True)
    ap.add_argument('--apply', action='store_true')
    args = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    E = load(args.data)
    book = dict(builtAt=datetime.date.today().isoformat(), rules=dict(minN=MIN_N), bands=rates(E))
    fx = fixtures(args.data, E)
    p1 = os.path.join(OUT, 'report-rates.candidate.json')
    p2 = os.path.join(OUT, 'ask-inputs.candidate.json')
    json.dump(book, open(p1, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    json.dump(fx, open(p2, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    for bid, b in book['bands'].items():
        print('%s평대 %d건: %s' % (bid, b['n'], ', '.join('%s %d%%' % (x['label'], x['rate']) for x in b['lines'])))
    print('시험 자료: 물어보기 견적 %d부' % len(fx))
    if args.apply:
        shutil.copyfile(p1, os.path.join(ROOT, 'src', 'data', 'sise', 'report-rates.json'))
        d = os.path.join(ROOT, 'src', 'lib', 'ask', 'report', '__fixtures__')
        os.makedirs(d, exist_ok=True)
        shutil.copyfile(p2, os.path.join(d, 'ask-inputs.json'))
        print('[반영] report-rates.json, ask-inputs.json')


if __name__ == '__main__':
    main()
