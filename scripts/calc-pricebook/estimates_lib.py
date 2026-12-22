# -*- coding: utf-8 -*-
"""
견적 판독 자료를 읽어 단가표 생성에 쓰는 공용 모듈 (홈 견적 계산기 단가표 v2용)

- 판독 자료 폴더(extracted/날짜/글번호.json)는 **읽기만** 한다.
- 개인정보 칸(전사문·업체명·주소·작성자·링크)은 담지 않는다.
- 금액은 부가세 별도 기준으로 맞춘다(부가세 포함 견적은 항목 합이 총액과 같을 때 1.1로 나눔).
- "올수리" = 견적 유형이 턴키이고 공사 범위가 부분이 아닌 견적서.
- "통과 묶음" = 올수리 + 평형(15~60평)을 아는 견적 중 이상값·판독 오류 규칙 4개를 통과한 견적.

작성: 2026년 12월 22일
"""
import glob
import json
import os
import re

import numpy as np

PY_RE = re.compile(r'(\d{2})\s*평')

# 견적서 공정 분류 → 분석 묶음(견적서에서 사람들이 묶어 쓰는 방식 그대로)
REAL_GROUPS = {
    'demolition': ['demolition'], 'window': ['window'], 'bathroom': ['bathroom'], 'furniture': ['furniture'],
    'woodwork': ['woodwork'], 'wallpaper': ['wallpaper'], 'flooring': ['flooring'], 'electrical': ['electrical'],
    'film': ['film'], 'painting': ['painting'], 'middledoor': ['middledoor'], 'plumbing': ['plumbing'],
    'aircon': ['aircon'], 'expansion': ['expansion'], 'misc': ['finishing', 'other'],
}
CORE = ['demolition', 'bathroom', 'furniture', 'woodwork', 'wallpaper', 'flooring', 'electrical']


def num(x):
    """숫자로 바꿀 수 있으면 float, 아니면 None"""
    try:
        return float(x) if x is not None and x != '' else None
    except Exception:
        return None


def pyeong_from_text(title, body):
    """제목·본문 앞부분에서 'NN평'이 한 값으로만 나올 때만 그 값을 쓴다"""
    vals = set()
    for t in (title or '', (body or '')[:600]):
        for m in PY_RE.finditer(t):
            v = int(m.group(1))
            if 10 <= v <= 80:
                vals.add(v)
    return vals.pop() if len(vals) == 1 else None


def load(data_dir):
    """견적서 목록을 돌려준다. data_dir = 판독 자료의 data 폴더(extracted, posts 가 들어 있는 곳)"""
    ests = []
    for f in sorted(glob.glob(os.path.join(data_dir, 'extracted', '*', '*.json'))):
        d = json.load(open(f, encoding='utf-8'))
        aid = str(d['articleId'])
        date = d['postDate']
        h = d.get('home') or {}
        post = {}
        pf = os.path.join(data_dir, 'posts', date, aid + '.json')
        if os.path.exists(pf):
            try:
                post = json.load(open(pf, encoding='utf-8'))
            except Exception:
                post = {}
        py = num(h.get('pyeongSupply')) or pyeong_from_text(post.get('title', ''), post.get('bodyText', ''))
        for i, e in enumerate(d.get('estimates') or []):
            vat = e.get('vatMode')
            total = num(e.get('total'))
            sub = num(e.get('subtotal'))
            # 부가세 별도 기준 합계: 공급가 > 포함 표기 총액 ÷ 1.1 > 총액 그대로
            base = sub if (sub and sub > 0) else (total / 1.1 if (total and vat == 'included') else total)
            items = []
            proc = {}
            for it in e.get('items') or []:
                a = num(it.get('amount'))
                p = it.get('process') or 'other'
                if a is not None:
                    proc[p] = proc.get(p, 0) + a
                items.append(dict(process=p, name=(it.get('rawName') or '') + ' ' + (it.get('stdName') or ''),
                                  spec=it.get('spec') or '', brand=it.get('brand') or '',
                                  qty=num(it.get('qty')), unit=(it.get('unit') or '').strip().lower(),
                                  up=num(it.get('unitPrice')), amt=a))
            isum = sum(proc.values())
            # 항목 금액에 부가세가 들어 있는 견적은 1.1로 나눠 맞춘다
            f_vat = 1 / 1.1 if (vat == 'included' and total and isum > 0 and isum / total >= 0.97) else 1.0
            p = {k: v * f_vat for k, v in proc.items()}
            g = {k: sum(p.get(x, 0) for x in procs) for k, procs in REAL_GROUPS.items()}
            full = bool(e.get('estimateType') == 'turnkey' and h.get('scope') != 'partial' and base and base > 0)
            ests.append(dict(aid=aid, est=i, date=date, py=py, vat=vat, base=base, f=f_vat, items=items, p=p, g=g,
                             psum=isum * f_vat, oh=p.get('overhead', 0), direct=sum(v for v in g.values() if v > 0), full=full))
    return ests


def is_clean(e):
    """보정에 쓰는 통과 묶음인지(거르는 규칙 4개)"""
    if not (e['full'] and e['py'] and 15 <= e['py'] <= 60):
        return False
    if e['psum'] > 0 and abs(e['psum'] - e['base']) / e['base'] > 0.10:
        return False  # 항목 합계가 견적서 합계와 10% 넘게 다름
    if e['base'] / e['py'] < 70e4 or e['base'] / e['py'] > 400e4:
        return False  # 평당 총액 70만원 미만 또는 400만원 초과
    if sum(1 for k in CORE if e['g'][k] > 0) <= 4:
        return False  # 핵심 7공정 중 4개 이하
    return True


def q(vals, p):
    """분위수(선형 보간)"""
    v = sorted(vals)
    if not v:
        return None
    k = (len(v) - 1) * p
    f = int(k)
    c = min(f + 1, len(v) - 1)
    return v[f] + (v[c] - v[f]) * (k - f)


def med(vals):
    return q(vals, 0.5)


def theil(x, y):
    """기울기의 가운데 값으로 긋는 직선(이상값에 덜 흔들림): y = a + b·x"""
    x = np.array(x, float)
    y = np.array(y, float)
    sl = []
    for i in range(len(x)):
        dx = x[i + 1:] - x[i]
        dy = y[i + 1:] - y[i]
        m = dx != 0
        sl.extend((dy[m] / dx[m]).tolist())
    b = float(np.median(sl))
    a = float(np.median(y - b * x))
    return a, b


def hits(e, inc, exc=None, procs=None):
    """견적서 e 에서 낱말 규칙에 맞는 줄"""
    return [i for i in e['items'] if (procs is None or i['process'] in procs)
            and re.search(inc, i['name'], re.I) and not (exc and re.search(exc, i['name'], re.I))]


def text(e, procs):
    """견적서 e 의 해당 공정 줄 이름·규격·브랜드를 한 줄로 이은 글"""
    return ' '.join(i['name'] + ' ' + i['spec'] + ' ' + i['brand'] for i in e['items'] if i['process'] in procs)
