# -*- coding: utf-8 -*-
"""
인테리어 시세 페이지 자료 생성기 — 실제 견적서 판독 자료 → 시세용 자료 파일(JSON)

[무엇을 만드나]
  품목 × 평형대마다 실제 견적 금액의 분포(가운데 값·범위·건수·금액 목록)와
  함께 적히는 항목 비율, 금액 차이를 만드는 요인, 숫자만 남긴 사례를 만든다.
  페이지(src/app/sise)는 이 파일만 읽는다. 운영 DB는 읽지도 쓰지도 않는다.

[집계 규칙] 홈 견적 계산기 2판 생성기와 같은 규칙(estimates_lib.py — 같은 파일의 사본)
  · 올수리 판정, 평형 환산, 겹쳐 올라온 견적 한 번만 세기, 물어보기 게시판 견적 포함, 부가세 별도 기준
  · 품목 금액은 올수리 견적 안에서 그 품목 줄의 합(전체 총액 품목은 거르는 규칙 4개를 통과한 견적의 합계)

[개인정보] 원문 문장·닉네임·주소·단지명·업체명·URL·사진은 담지 않는다.
  사례에는 평형대·분기·만원 단위(10만원 반올림) 금액과 "분류 이름"만 넣는다(견적서 줄 글자를 그대로 쓰지 않는다).

[쓰는 법]
  python scripts/sise/build_sise.py --data <견적 판독 자료의 data 폴더>           → out/sise.candidate.json, out/report.md 를 사람이 확인
  python scripts/sise/build_sise.py --data <...> --apply                           → src/data/sise/sise.json 에 반영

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
from estimates_lib import load, is_clean, q, med, hits, text  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(HERE, 'out')
MAN = 10000
MIN_PAGE = 30     # 이 건수 이상인 칸만 페이지로 만든다
MIN_THIN = 10     # 표에 "건수 적음"으로라도 보여 주는 하한. 그 아래는 비운다
MIN_FACTOR = 10   # 요인 비교에서 한쪽 묶음의 최소 건수
MIN_GAP = 1.10    # 요인으로 보여 주려면 묶음 사이 가운데 값이 이 배율 이상 벌어져야 한다

BANDS = [('20', '20평대', 20, 30), ('30', '30평대', 30, 40), ('40', '40평대', 40, 50)]

STORAGE = r'신발장|현관장|붙박이|장롱|화장대|파우더|창고장|베란다.*장|발코니.*장|드레스룸|시스템\s*선반'
OTHER_TILE = r'현관|베란다|발코니|세탁실|다용도|주방'
DOOR_INC = r'방문|문짝|ABS|도어|문틀|문선'
DOOR_EXC = r'중문|현관|터닝|손잡이|경첩|도어락|스토퍼|철거|필름|페인트|가스켓|클로저'


def lines_of(e, fn):
    return [i for i in e['items'] if fn(i) and (i['amt'] or 0) > 0]


def amt(e, ls):
    return sum(i['amt'] for i in ls) * e['f']


def has(e, pat, procs=None, exc=None):
    return any((i['amt'] or 0) > 0 for i in hits(e, pat, exc, procs))


# ── 품목 정의: 금액을 뽑는 방법, 줄을 분류하는 이름(사례·"무엇이 들어 있나"에 쓴다), 요인 비교 ──
def bath_lines(e):
    return lines_of(e, lambda i: (i['p0'] == 'bathroom' and not re.search(OTHER_TILE, i['name']))
                    or (i['process'] == 'plumbing' and re.search(r'방수|조적|젠다이', i['name'])))


def kitchen_lines(e):
    return lines_of(e, lambda i: i['process'] == 'furniture' and not re.search(STORAGE, i['name']))


def proc_lines(p):
    return lambda e: lines_of(e, lambda i: i['process'] == p)


def door_lines(e):
    return lines_of(e, lambda i: i['process'] == 'woodwork' and re.search(DOOR_INC, i['name'], re.I) and not re.search(DOOR_EXC, i['name'], re.I))


def closet_lines(e):
    return lines_of(e, lambda i: i['process'] == 'furniture' and re.search(r'붙박이|장롱', i['name']) and not re.search(r'철거|필름', i['name']))


def bath_count(e):
    t = ' '.join(i['name'] for i in e['items'] if i['p0'] == 'bathroom')
    a, b = bool(re.search(r'공용|거실', t)), bool(re.search(r'안방|부부', t))
    return '두 곳' if (a and b) else ('한 곳' if (a != b) else None)


def word(procs, rules):
    """줄 글자에 적힌 낱말로 견적을 가른다(앞 규칙부터, 겹치지 않음)"""
    def fn(e):
        t = text(e, procs)
        for label, pat in rules:
            if (pat(t) if callable(pat) else re.search(pat, t, re.I)):
                return label
        return None
    return fn


ITEMS = [
    dict(id='total', slug='full-remodel', label='인테리어 전체', h1='{band} 인테리어 비용', kw='올수리·전체 리모델링', unit='집 전체 공사 견적의 합계(부가세 별도)',
         lines=None, sample='clean',
         cats=[('철거', lambda i: i['process'] == 'demolition'), ('창호(샷시)', lambda i: i['process'] == 'window'), ('욕실·타일', lambda i: i['process'] == 'bathroom'),
               ('주방·가구', lambda i: i['process'] == 'furniture'), ('목공·방문', lambda i: i['process'] == 'woodwork'), ('도배', lambda i: i['process'] == 'wallpaper'),
               ('바닥', lambda i: i['process'] == 'flooring'), ('전기·조명', lambda i: i['process'] == 'electrical'), ('필름', lambda i: i['process'] == 'film'),
               ('배관·설비', lambda i: i['process'] == 'plumbing'), ('시스템 에어컨', lambda i: i['process'] == 'aircon'), ('발코니 확장', lambda i: i['process'] == 'expansion'),
               ('현관 중문', lambda i: i['process'] == 'middledoor'), ('도장', lambda i: i['process'] == 'painting')],
         includes=[('창호(샷시) 교체', lambda e: e['g']['window'] / e['py'] >= 20e4), ('시스템 에어컨', lambda e: e['g']['aircon'] > 0), ('발코니 확장', lambda e: e['g']['expansion'] > 0),
                   ('현관 중문', lambda e: e['g']['middledoor'] > 0), ('필름', lambda e: e['g']['film'] > 0), ('배관·설비', lambda e: e['g']['plumbing'] > 0)],
         factors=[('창호(샷시) 전체 교체', lambda e: '포함' if e['g']['window'] / e['py'] >= 20e4 else '미포함'),
                  ('시스템 에어컨', lambda e: '포함' if e['g']['aircon'] > 0 else '미포함'),
                  ('발코니 확장', lambda e: '포함' if e['g']['expansion'] > 0 else '미포함')]),
    dict(id='bathroom', label='욕실 리모델링', h1='{band} 욕실 리모델링 비용', kw='화장실 리모델링', unit='집 전체 공사 견적 안의 욕실 금액(방수·조적 줄 포함, 현관·베란다·주방 타일 제외)',
         lines=bath_lines,
         cats=[('방수', r'방수'), ('조적·젠다이', r'조적|젠다이'), ('타일', r'타일|줄눈|매지|에폭시'), ('도기·수전', r'양변기|변기|세면|수전|도기|샤워기|해바라기|악세|액세|휴지걸이|수건걸이'),
               ('욕실장·거울', r'욕실장|거울|수건장|슬라이딩장|수납장'), ('욕조·파티션', r'욕조|파티션|샤워부스|부스'), ('천장', r'천장|천정|돔'), ('철거', r'철거'), ('욕실 시공(일식)', r'욕실|화장실|UBR|리모델링|시공')],
         includes=[('방수 따로 적힘', lambda e: has(e, r'방수')), ('조적·젠다이', lambda e: has(e, r'조적|젠다이')), ('욕실장·거울장', lambda e: has(e, r'욕실장|거울장|수건장|슬라이딩장', ['bathroom'])),
                   ('샤워 파티션·부스', lambda e: has(e, r'파티션|샤워부스|샤워\s*부스', ['bathroom'])), ('욕조', lambda e: has(e, r'욕조', ['bathroom'], r'철거')), ('줄눈 시공', lambda e: has(e, r'줄눈|매지|케라폭시|에폭시'))],
         factors=[('욕실 수', bath_count),
                  ('도기', word(['bathroom'], [('수입 도기', r'아메리칸|스탠다드|콜러|토토|그로헤|한스그로헤|수입\s*도기|수입도기'), ('국산 도기', r'대림|이누스|계림|로얄|동서')]))]),
    dict(id='kitchen', label='주방 싱크대', h1='{band} 주방 싱크대 교체 비용', kw='싱크대 교체·주방 리모델링', unit='집 전체 공사 견적 안의 주방 가구 금액(신발장·붙박이장 등 수납가구 제외)',
         lines=kitchen_lines,
         cats=[('상판', r'상판|인조|세라믹|엔지니어드|칸스톤|하이막스'), ('냉장고장', r'냉장고'), ('키큰장', r'키큰'), ('아일랜드·식탁', r'아일랜드|식탁'),
               ('가전(쿡탑·후드·식기세척기)', r'쿡탑|인덕션|하이라이트|식기세척|오븐|후드|정수기|전기레인지'), ('싱크볼·수전', r'싱크볼|수전|씽크볼'), ('싱크대(상하부장)', r'싱크|씽크|상부|하부|주방|도어|몸통')],
         includes=[('냉장고장', lambda e: has(e, r'냉장고', ['furniture'], r'철거')), ('빌트인 가전(쿡탑·후드 등)', lambda e: has(e, r'쿡탑|인덕션|하이라이트|식기세척|오븐|후드|전기레인지', ['furniture', 'appliance'], r'배선|전용|단독|콘센트')),
                   ('키큰장', lambda e: has(e, r'키큰', ['furniture'])), ('아일랜드·식탁', lambda e: has(e, r'아일랜드|식탁', ['furniture']))],
         factors=[('상판', word(['furniture'], [('세라믹·엔지니어드스톤 상판', r'세라믹|엔지니어드|칸스톤|하이막스|스톤'), ('인조대리석 상판', r'인조')])),
                  ('아일랜드·식탁', lambda e: '있음' if has(e, r'아일랜드|식탁', ['furniture']) else '없음'),
                  ('냉장고장', lambda e: '있음' if has(e, r'냉장고', ['furniture'], r'철거') else '없음')]),
    dict(id='window', label='샷시(창호) 교체', h1='{band} 샷시 교체 비용', kw='창호 교체', unit='집 전체 공사 견적 안의 창호 금액 — 전체 교체로 보이는 견적만(평당 20만원 이상)',
         lines=proc_lines('window'), keep=lambda e, a: a / e['py'] >= 20e4, also_all=True, all_h1='샷시 교체 비용',
         cats=[('거실·발코니 창', r'거실|발코니|베란다|분합'), ('방 창', r'방|침실|안방'), ('주방·다용도실 창', r'주방|다용도|세탁'), ('방충망', r'방충'), ('철거·부자재', r'철거|실리콘|사다리|운반|양중'), ('창호(일식)', r'샷시|샤시|창호|창|KCC|LX|이중')],
         includes=[('방충망', lambda e: has(e, r'방충', ['window'])), ('창호 철거 따로 적힘', lambda e: has(e, r'철거', ['window'])), ('사다리차·양중', lambda e: has(e, r'사다리|양중|스카이', ['window']))],
         factors=[('창호 제품군', word(['window'], [('LX 계열', r'LX|LG|지인|하우시스|뷰프레임'), ('KCC·영림 계열', r'KCC|홈씨씨|영림|한화|휴그린|현대|금호|이건|윈체')]))]),
    dict(id='wallpaper', label='도배', h1='{band} 도배 비용', kw='벽지 도배', unit='집 전체 공사 견적 안의 도배 금액',
         lines=proc_lines('wallpaper'),
         cats=[('벽면 밑작업(퍼티·부직포)', r'퍼티|부직포|밑작업|초배'), ('천장 도배', r'천장|천정'), ('벽지 철거', r'철거|제거'), ('도배(벽지·시공)', r'도배|벽지|실크|합지|디아망|시공|인건')],
         includes=[('벽면 밑작업(퍼티·부직포)', lambda e: has(e, r'퍼티|부직포|밑작업|초배')), ('천장 도배 따로 적힘', lambda e: has(e, r'천장|천정', ['wallpaper'])), ('기존 벽지 철거', lambda e: has(e, r'철거|제거', ['wallpaper']))],
         factors=[('벽지', word(['wallpaper'], [('디아망·수입 실크', r'디아망|수입|디아만'), ('합지', r'합지'), ('실크벽지', r'실크')])),
                  ('벽면 밑작업', lambda e: '있음' if has(e, r'퍼티|부직포|밑작업|초배') else '없음')]),
    dict(id='flooring', label='바닥(마루·장판)', h1='{band} 바닥 시공 비용', kw='강마루·장판', unit='집 전체 공사 견적 안의 바닥재 금액',
         lines=proc_lines('flooring'),
         cats=[('걸레받이', r'걸레받이'), ('바닥 철거·샌딩', r'철거|샌딩'), ('바닥 보양·보수', r'보양|보수|수평|레벨'), ('강마루', r'마루'), ('장판', r'장판'), ('바닥 타일', r'타일|포세린'), ('바닥재(시공)', r'바닥|시공|인건')],
         includes=[('걸레받이 따로 적힘', lambda e: has(e, r'걸레받이', ['flooring'])), ('기존 바닥 철거', lambda e: has(e, r'철거|샌딩', ['flooring', 'demolition'], r'타일')), ('바닥 수평·보수', lambda e: has(e, r'수평|레벨|보수', ['flooring']))],
         factors=[('바닥재', word(['flooring'], [('섞임', lambda t: ('마루' in t and '장판' in t)), ('강마루', lambda t: '마루' in t), ('장판', lambda t: '장판' in t)]))]),
    dict(id='doors', label='방문 교체', h1='방문 교체 비용', kw='문짝·문틀 교체', unit='집 전체 공사 견적 안의 방문 줄 금액(문짝·문틀. 중문·현관문·손잡이 제외)', all_band=True,
         lines=door_lines,
         cats=[('문틀', r'문틀|문선|틀'), ('방문(문짝)', r'방문|문짝|ABS|도어')],
         includes=[('문틀까지 교체', lambda e: has(e, r'문틀|틀\s*포함|문선|/틀|\+틀', ['woodwork'], DOOR_EXC)), ('손잡이·경첩 따로 적힘', lambda e: has(e, r'손잡이|경첩|스토퍼|도어스톱', ['woodwork'], r'도어락')),
                   ('욕실 문 따로 적힘', lambda e: has(e, r'욕실\s*문|욕실문|화장실\s*문|화장실문', ['woodwork', 'bathroom']))],
         factors=[('문틀', lambda e: '문틀까지 교체' if has(e, r'문틀|틀\s*포함|문선|/틀|\+틀', ['woodwork'], DOOR_EXC) else '문짝만')]),
    dict(id='electrical', label='전기·조명', h1='{band} 전기·조명 공사 비용', kw='전기 공사', unit='집 전체 공사 견적 안의 전기·조명 금액',
         lines=proc_lines('electrical'),
         cats=[('스위치·콘센트', r'스위치|콘센트'), ('매립등·조명', r'다운라이트|매입등|매립등|조명|등기구|LED|센서등|방등|거실등'), ('간접조명', r'간접|라인조명|T5|티5'), ('배선·전용선', r'배선|전선|인덕션|전용|단독'),
               ('분전함·차단기', r'분전|차단기'), ('인터폰·감지기', r'인터폰|비디오폰|월패드|감지기'), ('실링팬', r'실링팬'), ('전기 공사(일식)', r'전기|공사|인건|시공')],
         includes=[('스위치·콘센트 교체', lambda e: has(e, r'스위치|콘센트', ['electrical'])), ('매립등', lambda e: has(e, r'다운라이트|매입등|매립등', ['electrical'])), ('간접조명', lambda e: has(e, r'간접|라인조명|T5|티5')),
                   ('인덕션 전용 배선', lambda e: has(e, r'인덕션|전용선|단독배선|단독 배선', None, r'인덕션\s*(쿡탑|설치$)|하이라이트')), ('전체 배선 교체', lambda e: has(e, r'배선\s*(전체|교체)|전체\s*배선|전기\s*배선|배선공사|전선\s*교체', ['electrical'])),
                   ('분전함·차단기', lambda e: has(e, r'분전함|분전반|차단기|두꺼비'))],
         factors=[('전체 배선 교체', lambda e: '있음' if has(e, r'배선\s*(전체|교체)|전체\s*배선|전기\s*배선|배선공사|전선\s*교체', ['electrical']) else '없음'),
                  ('간접조명', lambda e: '있음' if has(e, r'간접|라인조명|T5|티5') else '없음')]),
    dict(id='demolition', label='철거', h1='{band} 인테리어 철거 비용', kw='철거·폐기물', unit='집 전체 공사 견적 안의 철거 금액(폐기물 처리 포함)',
         lines=proc_lines('demolition'),
         cats=[('폐기물 처리', r'폐기물|잔재|반출|폐자재'), ('바닥(마루·장판) 철거', r'마루|장판|바닥|샌딩'), ('욕실 철거', r'욕실|화장실|타일'), ('주방·가구 철거', r'싱크|주방|가구|붙박이|신발장'), ('천장·몰딩·문 철거', r'천장|천정|몰딩|문|등박스'), ('확장부 철거', r'확장|날개벽|베란다|발코니'), ('철거(일식)', r'철거|인건')],
         includes=[('폐기물 처리 따로 적힘', lambda e: has(e, r'폐기물|잔재|반출')), ('바닥(마루) 철거', lambda e: has(e, r'마루|샌딩|바닥재\s*철거|장판\s*철거', ['demolition'], r'타일')),
                   ('욕실 철거 따로 적힘', lambda e: has(e, r'욕실|화장실', ['demolition'])), ('확장부·날개벽 철거', lambda e: has(e, r'확장|날개벽', ['demolition']))],
         factors=[('바닥(마루) 철거', lambda e: '있음' if has(e, r'마루|샌딩|바닥재\s*철거|장판\s*철거', ['demolition'], r'타일') else '없음')]),
    dict(id='middle-door', label='현관 중문', h1='현관 중문 설치 비용', kw='3연동 중문', unit='집 전체 공사 견적 안의 중문 금액', all_band=True,
         lines=proc_lines('middledoor'),
         cats=[('중문', r'중문|연동|스윙|슬라이딩|도어'), ('가벽·목공', r'가벽|목공|벽체')],
         includes=[('3연동', lambda e: has(e, r'연동', ['middledoor'])), ('여닫이·미닫이(스윙·슬라이딩)', lambda e: has(e, r'스윙|여닫이|슬라이딩|미닫이', ['middledoor'])), ('가벽 따로 적힘', lambda e: has(e, r'가벽', ['middledoor']))],
         factors=[('여는 방식', word(['middledoor'], [('3연동문', r'연동|초슬림|슬림'), ('여닫이·미닫이문', r'스윙|여닫이|슬라이딩|미닫이')]))]),
    dict(id='aircon', slug='system-aircon', label='시스템 에어컨', h1='시스템 에어컨 설치 비용', kw='천장형 에어컨', unit='집 전체 공사 견적 안의 시스템 에어컨 금액', all_band=True,
         lines=proc_lines('aircon'),
         cats=[('실내기·실외기', r'에어컨|실내기|실외기|천장형'), ('배관·설치', r'배관|설치|드레인|냉매'), ('단내림·목공', r'단내림|목공')],
         includes=[('배관·설치비 따로 적힘', lambda e: has(e, r'배관|설치|드레인', ['aircon'])), ('단내림 목공', lambda e: has(e, r'단내림|커튼박스', ['woodwork', 'aircon']))],
         factors=[]),
    dict(id='expansion', label='발코니 확장', h1='발코니(베란다) 확장 비용', kw='베란다 확장', unit='집 전체 공사 견적 안의 확장 금액', all_band=True,
         lines=proc_lines('expansion'),
         cats=[('거실 확장', r'거실'), ('주방 확장', r'주방'), ('방 확장', r'방|침실'), ('단열', r'단열|이보드|아이소핑크'), ('난방 배관', r'난방|배관|엑셀'), ('확장 공사(일식)', r'확장')],
         includes=[('거실 확장', lambda e: has(e, r'거실', ['expansion'])), ('방 확장', lambda e: has(e, r'방|침실', ['expansion'], r'주방')), ('주방 확장', lambda e: has(e, r'주방', ['expansion'])),
                   ('단열 따로 적힘', lambda e: has(e, r'단열|이보드|아이소핑크', ['expansion', 'woodwork']))],
         factors=[]),
    dict(id='film', label='필름 시공', h1='{band} 인테리어 필름 시공 비용', kw='문·문틀·샷시 필름', unit='집 전체 공사 견적 안의 필름 금액',
         lines=proc_lines('film'),
         cats=[('창틀(샷시) 필름', r'샷시|샤시|창호|창틀'), ('문·문틀 필름', r'문틀|문선|방문|도어|문'), ('가구·몰딩 필름', r'가구|신발장|붙박이|몰딩|싱크'), ('현관문 필름', r'현관|방화문'), ('필름(일식)', r'필름')],
         includes=[('창틀(샷시) 필름', lambda e: has(e, r'샷시|샤시|창호|창틀', ['film'])), ('문·문틀 필름', lambda e: has(e, r'문틀|문선|방문|도어', ['film'])), ('현관문 필름', lambda e: has(e, r'현관문|방화문', ['film']))],
         factors=[('필름 범위', word(['film'], [('창틀 포함', r'샷시|샤시|창호|창틀'), ('문·문틀 위주', r'문틀|문선|방문|도어|몰딩|가구|신발장|붙박이')]))]),
    dict(id='closet', label='붙박이장', h1='{band} 붙박이장 비용', kw='붙박이장 시공', unit='집 전체 공사 견적 안의 붙박이장 줄 금액',
         lines=closet_lines,
         cats=[('붙박이장', r'붙박이|장롱')],
         includes=[('신발장도 같이', lambda e: has(e, r'신발장|현관장', ['furniture'], r'철거|필름')), ('화장대', lambda e: has(e, r'화장대|파우더', ['furniture']))],
         factors=[]),
]


def quarter(date):
    y, m = int(date[:4]), int(date[5:7])
    return '%d년 %d분기' % (y, (m - 1) // 3 + 1)


def r10(v):
    """원 → 10만원 단위로 반올림한 만원"""
    return int(round(v / (10 * MAN)) * 10)


def stats(vals):
    return dict(n=len(vals), median=round(med(vals) / MAN), p25=round(q(vals, .25) / MAN), p75=round(q(vals, .75) / MAN), p10=round(q(vals, .1) / MAN), p90=round(q(vals, .9) / MAN))


def hist(vals):
    """금액대별 실제 건수(막대 6~8칸). 10%~90% 범위를 보기 좋은 폭으로 나누고, 그 밖의 견적은 양 끝 칸에 모은다.
    양 끝 칸은 open=True("이하"/"이상")로 표시한다."""
    v = sorted(r10(a) for a in vals)
    lo, hi = round(q(vals, .1) / MAN), round(q(vals, .9) / MAN)
    steps = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000]
    # 실제로 생기는 칸 수(눈금에 맞춰 내림·올림한 뒤)가 6칸 이하가 되는 가장 작은 폭
    step = next((s for s in steps if (-(-hi // s) * s - (lo // s) * s) / s <= 6), 2000)
    start = (lo // step) * step
    end = -(-hi // step) * step
    if end <= start:
        end = start + step
    edges = list(range(start, end + 1, step))
    bins = [dict(lo=edges[k], hi=edges[k + 1], n=0) for k in range(len(edges) - 1)]
    bins = [dict(lo=None, hi=start, n=0)] + bins + [dict(lo=end, hi=None, n=0)]
    for x in v:
        if x < start:
            bins[0]['n'] += 1
        elif x >= end:
            bins[-1]['n'] += 1
        else:
            bins[1 + int((x - start) // step)]['n'] += 1
    return [b for b in bins if b['n'] > 0 or (b['lo'] is not None and b['hi'] is not None)]


def checks(it, rs):
    """범위를 크게 벗어난 견적에서 "확인해 볼 것": 같이 적히는 항목이 비싼 쪽(상위 25%)과 싼 쪽(하위 25%)에서
    얼마나 자주 적혔나. 두 쪽 차이가 10%p 이상인 항목만, 차이 큰 순서로 3개까지"""
    vals = [a for _, a, _ in rs]
    p25, p75 = q(vals, .25), q(vals, .75)
    top = [r for r in rs if r[1] >= p75]
    bot = [r for r in rs if r[1] <= p25]
    if not top or not bot:
        return []
    rows = []
    for label, fn in it['includes']:
        rt = round(sum(1 for r in top if fn(r[0])) / len(top) * 100)
        rb = round(sum(1 for r in bot if fn(r[0])) / len(bot) * 100)
        rows.append(dict(label=label, top=rt, bottom=rb))
    gap = [r for r in rows if r['top'] - r['bottom'] >= 10]
    gap.sort(key=lambda r: -(r['top'] - r['bottom']))
    return gap[:3]


def cat_of(it, i):
    for label, rule in it['cats']:
        if (rule(i) if callable(rule) else re.search(rule, i['name'], re.I)):
            return label
    return '그 밖'


def build(E):
    FULL = [e for e in E if e['full'] and e['py'] and 15 <= e['py'] <= 60]
    CLEAN = [e for e in E if is_clean(e)]
    pages, table = [], []
    for it in ITEMS:
        base = CLEAN if it.get('sample') == 'clean' else FULL
        rows = []   # (견적, 금액, 줄)
        for e in base:
            ls = it['lines'](e) if it['lines'] else [i for i in e['items'] if (i['amt'] or 0) > 0]
            a = e['base'] if it['lines'] is None else amt(e, ls)
            if a <= 0 or (it.get('keep') and not it['keep'](e, a)):
                continue
            rows.append((e, a, ls))
        band_rows = {b[0]: [r for r in rows if b[2] <= r[0]['py'] < b[3]] for b in BANDS}
        band_rows['all'] = rows
        band_stat = {k: (stats([a for _, a, _ in v]) if len(v) >= MIN_THIN else dict(n=len(v))) for k, v in band_rows.items()}
        table.append(dict(item=it['id'], label=it['label'], **{k: band_stat[k]['n'] for k in ('20', '30', '40', 'all')}))
        table[-1]['stats'] = band_stat   # 칸마다 건수·가운데 값·범위(건수 10건 미만이면 건수만)
        for bid in (['all'] if it.get('all_band') else ['20', '30', '40'] + (['all'] if it.get('also_all') else [])):
            rs = band_rows[bid]
            if len(rs) < MIN_PAGE:
                continue
            vals = [a for _, a, _ in rs]
            bname = dict((b[0], b[1]) for b in BANDS).get(bid, '')
            # 무엇이 들어 있나: 이 칸의 견적 가운데 그 항목이 따로 적힌 비율
            inc = []
            for label, fn in it['includes']:
                hit = [r for r in rs if fn(r[0])]
                inc.append(dict(label=label, rate=round(len(hit) / len(rs) * 100), n=len(hit)))
            # 왜 차이가 나나: 같은 칸 안에서 낱말·조건으로 가른 묶음의 가운데 값
            fac = []
            for label, fn in it['factors']:
                grp = {}
                for e, a, _ in rs:
                    k = fn(e)
                    if k and k != '섞임':
                        grp.setdefault(k, []).append(a)
                gs = [dict(label=k, n=len(v), median=round(med(v) / MAN), thin=len(v) < MIN_PAGE) for k, v in grp.items() if len(v) >= MIN_FACTOR]
                # 가운데 값 차이가 10%에 못 미치면 "차이를 만드는 요인"으로 내세우지 않는다
                if len(gs) >= 2 and max(g['median'] for g in gs) >= MIN_GAP * min(g['median'] for g in gs):
                    fac.append(dict(label=label, groups=sorted(gs, key=lambda g: g['median'])))
            # 실제 사례: 하위 25%·가운데·상위 25% 근처에서 고른다(분류가 3줄 이상 나오는 견적만). 금액은 10만원 단위, 시기는 분기
            cases = []
            used = set()
            for target in (.2, .4, .5, .65, .85):
                tv = q(vals, target)
                cand = sorted(rs, key=lambda r: abs(r[1] - tv))
                best = None
                for e, a, ls in cand[:12]:
                    if (e['aid'], e['est']) in used or e['aid'] in {u[0] for u in used}:
                        continue
                    cats = {}
                    for i in ls:
                        c = cat_of(it, i)
                        cats[c] = cats.get(c, 0) + i['amt'] * e['f']
                    top = [(c, v) for c, v in sorted(cats.items(), key=lambda x: -x[1]) if r10(v) > 0][:4]
                    # 가까운 12건 가운데 줄 분류가 가장 여러 가지로 나오는 견적을 고른다(같은 글의 견적은 한 번만)
                    if top and (best is None or len(top) > len(best[3])):
                        best = (e, a, ls, top)
                    if len(top) >= 3:
                        break
                if best:
                    e, a, ls, top = best
                    used.add((e['aid'], e['est']))
                    cases.append(dict(band='%d평대' % (int(e['py']) // 10 * 10), when=quarter(e['date']), amount=r10(a), lines=[dict(label=c, amount=r10(v)) for c, v in top]))
            pys = [e['py'] for e, _, _ in rs]
            pages.append(dict(
                slug=it.get('slug', it['id']) if bid == 'all' else '%s-%spy' % (it.get('slug', it['id']), bid), item=it['id'], itemLabel=it['label'], band=bid, bandLabel=bname or '전체 평형',
                h1=it['all_h1'] if (bid == 'all' and it.get('all_h1')) else it['h1'].format(band=bname), keyword=it['kw'], unit=it['unit'], pyMedian=round(med(pys)), pyRange=[int(min(pys)), int(max(pys))], pyMid=[round(q(pys, .25)), round(q(pys, .75))],
                **stats(vals), values=sorted(r10(a) for a in vals),
                bands=[dict(band=b[0], label=b[1], thin=band_stat[b[0]]['n'] < MIN_PAGE, slug=('%s-%spy' % (it.get('slug', it['id']), b[0])) if (band_stat[b[0]]['n'] >= MIN_PAGE and not it.get('all_band')) else None, **band_stat[b[0]])
                       for b in BANDS if band_stat[b[0]]['n'] >= MIN_THIN],
                hist=hist(vals), checks=checks(it, rs),
                includes=sorted(inc, key=lambda x: -x['rate']), factors=fac, cases=cases))
    book = dict(meta=dict(builtAt=datetime.date.today().isoformat(), period=[min(e['date'] for e in E), max(e['date'] for e in E)],
                          counts=dict(estimates=len(E), full=len([e for e in E if e['full']]), clean=len(CLEAN), ask=sum(1 for e in E if e['ask']),
                                      lines=sum(1 for e in E for i in e['items'] if (i['amt'] or 0) > 0)),
                          rules=dict(minPage=MIN_PAGE, minThin=MIN_THIN, minFactor=MIN_FACTOR)),
                pages=pages,
                # 품목 × 평형대 건수 표("이 숫자는 어떻게 만들었나" 페이지). 칸마다 건수와, 10건 이상이면 가운데 값
                table=[dict(item=t['item'], label=t['label'], cells={k: dict(n=t['stats'][k]['n'], median=t['stats'][k].get('median')) for k in ('20', '30', '40', 'all')}) for t in table])
    return book, table


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', required=True, help='견적 판독 자료의 data 폴더(extracted 가 들어 있는 곳)')
    ap.add_argument('--apply', action='store_true', help='후보를 src/data/sise/sise.json 으로 복사')
    args = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    book, table = build(load(args.data))
    json.dump(book, open(os.path.join(OUT, 'sise.candidate.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    json.dump(table, open(os.path.join(OUT, 'counts.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    L = ['# 시세 자료 후보 — %s 생성' % book['meta']['builtAt'], '',
         '자료: 견적서 %d장(물어보기 견적 %d장 포함) · 올수리 %d장 · 통과 묶음 %d장 · %s ~ %s · 부가세 별도' % (book['meta']['counts']['estimates'], book['meta']['counts']['ask'], book['meta']['counts']['full'], book['meta']['counts']['clean'], *book['meta']['period']), '',
         '## 품목 × 평형대 건수', '', '| 품목 | 20평대 | 30평대 | 40평대 | 전체(15~60평) |', '|---|---|---|---|---|']
    for t in table:
        L.append('| %s | %d | %d | %d | %d |' % (t['label'], t['20'], t['30'], t['40'], t['all']))
    L += ['', '## 만들어진 페이지', '', '| 주소 | 제목 | 건수 | 가운데 값 | 절반 범위 | 10%~90% | 요인 | 사례 |', '|---|---|---|---|---|---|---|---|']
    for p in book['pages']:
        L.append('| /sise/%s | %s | %d | %s만 | %s~%s만 | %s~%s만 | %d | %d |' % (p['slug'], p['h1'], p['n'], format(p['median'], ','), format(p['p25'], ','), format(p['p75'], ','), format(p['p10'], ','), format(p['p90'], ','), len(p['factors']), len(p['cases'])))
    report = chr(10).join(L) + chr(10)
    open(os.path.join(OUT, 'report.md'), 'w', encoding='utf-8').write(report)
    print(report)
    if args.apply:
        dst = os.path.join(ROOT, 'src', 'data', 'sise', 'sise.json')
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copyfile(os.path.join(OUT, 'sise.candidate.json'), dst)
        print('[반영] ' + dst)


if __name__ == '__main__':
    main()
