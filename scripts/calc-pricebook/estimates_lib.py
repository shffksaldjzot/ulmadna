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


# 줄 다시 묶기(운영자 결정 2026-12-22): 견적서가 적어 둔 공정과 계산기 묶음이 어긋나는 줄을 옮긴다.
#  (원래 공정, 줄 이름에 있어야 할 낱말, 있으면 안 되는 낱말, 옮길 공정) — 위에서부터 처음 맞는 규칙 하나만 적용
EXPANSION_WORK = r'확장\s*공사|확장공사|(거실|방|주방|베란다|발코니)\s*확장|재확장|확장\s*\(|확장\s*-|확장_'  # 확장 공사 자체를 가리키는 줄
RECLASS = [
    ('bathroom', r'방수|조적|젠다이', None, 'plumbing'),                    # 욕실 방수·조적은 배관·설비로 모은다
    ('woodwork', r'중문', None, 'middledoor'),                              # 목공 칸에 적힌 중문은 현관 중문으로
    ('woodwork', EXPANSION_WORK, None, 'expansion'),                        # 목공 칸에 적힌 확장 공사는 발코니 확장으로
    ('window', r'터닝', None, 'woodwork'),                                  # 터닝도어는 목공 세부 항목
    ('expansion', r'단열|이보드|아이소핑크', EXPANSION_WORK, 'woodwork'),   # 확장 칸의 "단열만 적힌 줄"은 목공 세부 항목(확장부 단열)
]


def reclass(process, name):
    """줄 하나의 공정을 위 규칙대로 옮긴다"""
    for src, inc, exc, dst in RECLASS:
        if process == src and re.search(inc, name) and not (exc and re.search(exc, name)):
            return dst
    return process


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


# ── 평형 읽기 규칙(2026-12-22 고침) ──
EXC_TO_SUP = 1.3       # 전용 평 → 공급 평(판독 칸에 둘 다 적힌 견적의 공급÷전용 가운데 값, load() 가 자료에서 다시 계산해 덮어쓴다)
WIDE_MIN_PP = 100e4    # 판독 칸이 '부분'인 견적을 올수리로 보는 평당 금액 하한. 직접 읽어 보니 평당 70~100만원대는 욕실·주방을 일부만 손댄 가벼운 공사가 섞여 있어 100만원으로 잡았다
SQM_TO_SUP = 0.4       # 전용 ㎡(타입 숫자 59·84·101·114…) → 공급 평. 전용률 약 76% 가정(84㎡ → 34평, 59㎡ → 24평). 판독 칸에 타입과 공급 평이 같이 적힌 견적(59 → 24~26평, 84 → 33~35평)과 맞는다


def supply_pyeong(h, title, body, rules='new'):
    """집 정보 칸·제목·본문에서 공급 평형을 정한다. 돌려주는 값: (평형, 어디서 읽었나)"""
    sup = num(h.get('pyeongSupply'))
    exc = num(h.get('pyeongExclusive'))
    m = re.match(r'\s*(\d{2,3})', str(h.get('typeCode') or ''))
    tc = int(m.group(1)) if m else None
    if rules == 'old':
        if sup:
            return sup, '공급 평형 칸'
        t = pyeong_from_text(title, body)
        return (t, '제목·본문') if t else (None, '없음')
    # 새 규칙 ①: 공급 칸이 60을 넘으면 평이 아니라 ㎡로 적힌 것(타입 숫자가 같이 있으면 타입으로, 없으면 공급 ㎡ ÷ 3.3058)
    if sup and sup > 60:
        if tc and 39 <= tc <= 200:
            return round(tc * SQM_TO_SUP), '타입 숫자(㎡) 환산'
        return round(sup / 3.3058), '공급 ㎡ 환산'
    # 새 규칙 ②: 공급 칸에 타입 숫자가 그대로 들어간 경우(공급 59 + 타입 59)
    if sup and tc and sup == tc and tc in (49, 59, 74, 84, 101, 114, 124, 134, 135):
        return round(tc * SQM_TO_SUP), '타입 숫자(㎡) 환산'
    if sup:
        return sup, '공급 평형 칸'
    t = pyeong_from_text(title, body)
    if t:
        return t, '제목·본문'
    # 새 규칙 ③: 공급 칸이 비었고 타입 숫자나 전용 칸만 있는 경우
    if tc and 39 <= tc <= 200:
        return round(tc * SQM_TO_SUP), '타입 숫자(㎡) 환산'
    if exc and exc >= 40:
        return round(exc * SQM_TO_SUP), '전용 ㎡ 환산'
    if exc and 8 <= exc < 40:
        return round(exc * EXC_TO_SUP), '전용 평 환산'
    return None, '없음'


def load(data_dir, rules='new', wide=True):
    """견적서 목록을 돌려준다. data_dir = 판독 자료의 data 폴더(extracted, posts 가 들어 있는 곳)

    extracted/날짜/*.json 을 전부 읽는다 — 카페 글(숫자.json)과 물어보기 게시판 견적(ask-번호.json)이 함께 들어 있다.
    rules='old' 는 2026-12-22 이전 규칙(견줘 보기용). wide=False 는 새 규칙에서 올수리 넓히기만 끈 것(견줘 보기용). 새 규칙에서 달라진 것:
      · 평형: 공급 칸이 ㎡로 적힌 경우·타입 숫자·전용 칸만 있는 경우를 공급 평으로 환산
      · 합계: 합계 칸이 비었으면 항목 금액의 합을 합계로 쓴다(올수리로 세는 것은 핵심 공정 5개 이상이 읽힌 견적만)
      · 올수리: (턴키이고 범위가 부분이 아님) 또는 (핵심 7공정 중 6개 이상이 들어 있고 평당 100만원 이상 — 판독 칸은 부분이지만 사실상 집 전체 공사)
      · 같은 견적서가 다른 글로 두 번 올라온 것(평형·합계·항목 수가 같음)은 한 번만 센다
    """
    global EXC_TO_SUP
    files = sorted(glob.glob(os.path.join(data_dir, 'extracted', '*', '*.json')))
    docs = [json.load(open(f, encoding='utf-8')) for f in files]
    if rules != 'old':
        pairs = []
        for d in docs:
            h = d.get('home') or {}
            s_, x_ = num(h.get('pyeongSupply')), num(h.get('pyeongExclusive'))
            if s_ and x_ and 8 <= x_ < 40 and x_ < s_ <= 60:
                pairs.append(s_ / x_)
        if len(pairs) >= 10:
            EXC_TO_SUP = round(med(pairs), 2)
    ests = []
    seen = set()
    for d in docs:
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
        py, py_src = supply_pyeong(h, post.get('title', ''), post.get('bodyText', ''), rules)
        for i, e in enumerate(d.get('estimates') or []):
            vat = e.get('vatMode')
            total = num(e.get('total'))
            sub = num(e.get('subtotal'))
            # 부가세 별도 기준 합계: 공급가 > 포함 표기 총액 ÷ 1.1 > 총액 그대로
            base = sub if (sub and sub > 0) else (total / 1.1 if (total and vat == 'included') else total)
            items = []
            proc = {}
            proc0 = {}   # 줄을 다시 묶기 전(견적서가 적은 공정 그대로)의 공정별 합 — 예전 계산기와 견줄 때 쓴다
            bath0 = 0.0  # 견적서가 욕실 칸에 적은 금액 합(방수·조적을 옮기기 전) — 욕실 수 차이를 볼 때만 쓴다
            for it in e.get('items') or []:
                a = num(it.get('amount'))
                if a is not None and (it.get('process') or 'other') == 'bathroom':
                    bath0 += a
                p = reclass(it.get('process') or 'other', (it.get('rawName') or '') + ' ' + (it.get('stdName') or ''))
                if a is not None:
                    proc[p] = proc.get(p, 0) + a
                    p0_ = it.get('process') or 'other'
                    proc0[p0_] = proc0.get(p0_, 0) + a
                items.append(dict(process=p, p0=it.get('process') or 'other', name=(it.get('rawName') or '') + ' ' + (it.get('stdName') or ''),
                                  spec=it.get('spec') or '', brand=it.get('brand') or '',
                                  qty=num(it.get('qty')), unit=(it.get('unit') or '').strip().lower(),
                                  up=num(it.get('unitPrice')), amt=a))
            isum = sum(proc.values())
            # 항목 금액에 부가세가 들어 있는 견적은 1.1로 나눠 맞춘다
            f_vat = 1 / 1.1 if (vat == 'included' and total and isum > 0 and isum / total >= 0.97) else 1.0
            base_src = '합계 칸'
            if rules != 'old' and not (base and base > 0) and isum > 0:
                # 합계 칸이 빈 견적: 항목 금액의 합을 합계로 쓴다(부가세 표기가 "포함"이면 1.1로 나눈다)
                f_vat = 1 / 1.1 if vat == 'included' else 1.0
                base = isum * f_vat
                base_src = '항목 합'
            if rules != 'old':
                # 같은 견적서가 다른 글로 한 번 더 올라온 것: 평형·합계·항목 수가 같으면 한 번만 센다(합계를 모르면 항목 합까지 같아야 함)
                key = (py, round(base), len(items)) if (base and base > 0) else (py, 0, len(items), round(isum))
                if isum > 0 and len(items) >= 5 and key in seen:
                    continue
                seen.add(key)
            p = {k: v * f_vat for k, v in proc.items()}
            g = {k: sum(p.get(x, 0) for x in procs) for k, procs in REAL_GROUPS.items()}
            g0 = {k: sum(proc0.get(x, 0) * f_vat for x in procs) for k, procs in REAL_GROUPS.items()}
            etype = e.get('estimateType')
            ncore = sum(1 for k in CORE if g[k] > 0)
            full_label = bool(etype == 'turnkey' and h.get('scope') != 'partial' and base and base > 0)
            if full_label and base_src == '항목 합' and ncore < 5:
                full_label = False  # 합계 칸이 빈 견적은 핵심 공정이 5개 이상 읽힌 것만 올수리로 본다(한두 공정만 읽힌 견적서 조각을 막는다)
            full_wide = bool(rules != 'old' and wide and not full_label and etype not in ('material_only', 'labor_only') and ncore >= 6
                             and py and base and base / py >= WIDE_MIN_PP)
            ests.append(dict(aid=aid, est=i, date=date, py=py, py_src=py_src, vat=vat, base=base, base_src=base_src, f=f_vat, items=items, p=p, g=g, g0=g0,
                             psum=isum * f_vat, oh=p.get('overhead', 0), direct=sum(v for v in g.values() if v > 0),
                             full=full_label or full_wide, full_src=('판독 칸(턴키·부분 아님)' if full_label else ('핵심 공정 6개 이상' if full_wide else '')),
                             etype=etype, scope=h.get('scope'), ask=aid.startswith('ask-'), bath0=bath0 * f_vat))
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
