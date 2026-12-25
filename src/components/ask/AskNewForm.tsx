// ──────────────────────────────────────────────
// 물어보기 — 질문 쓰기 양식 (시안 new.html 그대로)
//
// 흐름:
//   1) 로그인 확인 → 안 했으면 카카오 로그인 화면(돌아올 곳 = 이 화면)
//   2) 닉네임 확인 → 없으면 닉네임 정하는 화면(돌아올 곳 = 이 화면)
//   3) 두 갈래(견적서 봐주세요 / 비용 물어보기) · 블로그 글 맥락 칩 · 사진 1~5장 ·
//      제목(60자) · 평형 · 지역 · 공정 칩 · 설명 · 안내 3줄
//   4) [질문 올리기] → POST /api/ask/posts → 만들어진 질문 화면으로 이동
//
// 사진은 고르는 즉시 올린다: 서버에서 "서명된 업로드 주소"를 받아 Supabase 비공개
// 보관함에 바로 올린다(서버를 거치지 않아 10MB도 된다). 올라간 경로만 질문과 함께 보낸다.
// 작성일: 2026년 10월 03일
// ──────────────────────────────────────────────
'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { ASK_CATEGORIES, LIMITS, PHOTO_TYPES, PYEONG_OPTIONS, REGIONS, TRADES, kindFromCategory, type AskCategory } from '@/lib/ask/constants';
import { askHref } from '@/lib/ask/format';
import { showAskToast } from './AskToast';
import { IcBack } from './icons';
import { AskQuotaLine, quotaLocked, useAskQuota } from './AskQuota';
import AskNotifyField, { notifyPayload, notifyProblem, useNotifyAvailability, type NotifyValue } from './AskNotifyField';
import SiseIcon from '@/components/sise/SiseIcon';
import { STATS_CONSENT_DEFAULT } from '@/lib/ask/report/consent';
// 행동 측정(2026-12-23): 질문 쓰기 시작·견적서 올리기 시작·질문 올림 — 쓴 글자·사진은 보내지 않는다
import { onceInView, trackBh } from '@/lib/behavior';

/** 고른 사진 한 장의 상태 */
interface PickedPhoto {
  key: string; // 화면용 고유값
  name: string;
  preview: string | null; // 미리보기 주소(heic는 브라우저가 못 그려서 null)
  status: 'uploading' | 'done' | 'error';
  path: string | null; // 올라간 보관함 경로
}

// 2026-12-22 내 견적서 비교(report): 같은 양식을 쓰되 말머리는 "견적서 봐주세요"로 고정, 제목은 자동,
//   평형 필수, 공사 범위(집 전체/부분)를 고르고, 통계 동의 칸(consent=스위치 켜짐일 때만)을 보여 준다.
const REPORT_TRADES = TRADES.filter((t) => t !== '전체 올수리');

export default function AskNewForm({
  fromSlug,
  fromTitle,
  report = false,
  consent = false,
  initialCategory = null,
}: {
  fromSlug: string | null;
  fromTitle: string | null;
  report?: boolean;
  consent?: boolean;
  /** 글에서 미리 고른 말머리(?cat=, 2026-12-25). 바꿀 수 있다 */
  initialCategory?: AskCategory | null;
}) {
  const router = useRouter();
  const { status } = useSession();
  const [ready, setReady] = useState(false); // 로그인·닉네임 확인 끝났는지

  // 말머리(필수) — 처음엔 비어 있고, 안 고르면 올리기 단추가 잠긴다(견적서 비교는 처음부터 "견적서 봐주세요")
  const [category, setCategory] = useState<AskCategory | null>(report ? 'estimate' : initialCategory);
  // 견적서 비교: 공사 범위와 통계 동의
  const [scope, setScope] = useState<'full' | 'partial' | null>(null);
  const [statsOk, setStatsOk] = useState(STATS_CONSENT_DEFAULT);
  // 옛 두 갈래(kind)는 말머리에서 정해진다: 견적서 봐주세요=estimate(사진 필수), 나머지=cost
  const kind = category ? kindFromCategory(category) : null;
  const [from, setFrom] = useState<string | null>(fromSlug);
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  // 통계 동의 칸: 견적서 비교·견적서 말머리이거나 사진을 한 장이라도 고르면 보인다(사이트 스위치 켜짐일 때)
  const showConsent = consent && (report || kind === 'estimate' || photos.length > 0);
  const [title, setTitle] = useState('');
  const [pyeongSel, setPyeongSel] = useState(''); // '' | 'custom' | PYEONG_OPTIONS 번호
  const [pyeongCustom, setPyeongCustom] = useState('');
  const [region, setRegion] = useState('');
  const [trades, setTrades] = useState<string[]>([]);
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // 오늘 남은 질문 수(하루 3개) — 0개면 올리기 단추를 막고 자정까지 카운트다운
  const quota = useAskQuota();
  // 답변 알림 받기(기본 꺼짐) — 서버가 available 일 때만 칸이 보인다(2026-12-22)
  const notifyAvail = useNotifyAvailability(ready);
  const [notify, setNotify] = useState<NotifyValue>({ on: false, phone: '', accountPhone: null });
  const notifyNow: NotifyValue = { ...notify, accountPhone: notifyAvail.accountPhone };
  const noQuota = quotaLocked(quota); // 전체 마감이거나 내 몫(하루 1개)을 다 썼으면 잠금

  // 이 화면 주소(로그인·닉네임 화면에서 돌아올 곳)
  const selfQs = [fromSlug ? `from=${encodeURIComponent(fromSlug)}` : '', initialCategory ? `cat=${initialCategory}` : ''].filter(Boolean).join('&');
  const selfUrl = report ? '/ask/new?report=1' : `/ask/new${selfQs ? `?${selfQs}` : ''}`;

  // ── 1·2) 로그인·닉네임 확인 ──
  useEffect(() => {
    if (status === 'loading') return;
    if (status === 'unauthenticated') {
      window.location.replace(`/login?callbackUrl=${encodeURIComponent(selfUrl)}`);
      return;
    }
    let alive = true;
    fetch('/api/ask/profile', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d: { nickname?: string | null }) => {
        if (!alive) return;
        if (!d.nickname) window.location.replace(`/ask/nickname?next=${encodeURIComponent(selfUrl)}`);
        else setReady(true);
      })
      .catch(() => alive && setReady(true)); // 확인 실패 시엔 일단 쓰게 두고, 보낼 때 서버가 다시 확인
    return () => {
      alive = false;
    };
  }, [status, selfUrl]);

  // 화면을 떠날 때 미리보기 주소를 정리(메모리 새는 것 방지)
  useEffect(() => () => photos.forEach((p) => p.preview && URL.revokeObjectURL(p.preview)), []); // eslint-disable-line react-hooks/exhaustive-deps

  /** 사진 한 장 올리기: 허가증(서명 주소) 받기 → 보관함에 바로 올리기 */
  async function uploadOne(file: File, key: string) {
    const mark = (patch: Partial<PickedPhoto>) => setPhotos((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));
    try {
      const r = await fetch('/api/ask/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ size: file.size, type: file.type || 'image/heic' }),
      });
      const d = (await r.json()) as { path?: string; signedUrl?: string; error?: string };
      if (!r.ok || !d.path || !d.signedUrl) throw new Error(d.error || '사진을 올리지 못했어요');
      // Supabase 서명 업로드 방식 그대로(폼 데이터에 파일 한 개)
      const fd = new FormData();
      fd.append('cacheControl', '3600');
      fd.append('', file);
      const up = await fetch(d.signedUrl, { method: 'PUT', body: fd, headers: { 'x-upsert': 'false' } });
      if (!up.ok) throw new Error('사진을 올리지 못했어요');
      mark({ status: 'done', path: d.path });
    } catch (e) {
      mark({ status: 'error' });
      showAskToast(e instanceof Error ? e.message : '사진을 올리지 못했어요');
    }
  }

  /** 사진 고르기 — 형식·크기·장수 검사 뒤 바로 올리기 시작 */
  function onPick(list: FileList | null) {
    if (!list) return;
    if (list.length > 0 && onceInView('ask_upload_start')) trackBh('ask_upload_start', { place: report ? 'report' : category ?? 'none' });
    const room = LIMITS.photosMax - photos.length;
    const files = Array.from(list).slice(0, Math.max(0, room));
    if (list.length > room) showAskToast(`사진은 ${LIMITS.photosMax}장까지예요`);
    for (const f of files) {
      const type = f.type || (/\.hei[cf]$/i.test(f.name) ? 'image/heic' : '');
      if (!PHOTO_TYPES.includes(type)) {
        showAskToast('jpg · png · heic 사진만 올릴 수 있어요');
        continue;
      }
      if (f.size > LIMITS.photoBytes) {
        showAskToast('사진은 한 장에 10MB까지예요');
        continue;
      }
      const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const preview = type.includes('hei') ? null : URL.createObjectURL(f);
      setPhotos((prev) => [...prev, { key, name: f.name, preview, status: 'uploading', path: null }]);
      void uploadOne(f, key);
    }
    if (fileRef.current) fileRef.current.value = '';
  }

  function removePhoto(key: string) {
    setPhotos((prev) => {
      const p = prev.find((x) => x.key === key);
      if (p?.preview) URL.revokeObjectURL(p.preview);
      return prev.filter((x) => x.key !== key);
    });
  }

  function toggleTrade(t: string) {
    setTrades((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  }

  const pyeongValue = (): number | null => {
    const opt = pyeongSel !== '' && pyeongSel !== 'custom' ? PYEONG_OPTIONS[Number(pyeongSel)] : null;
    return opt ? opt.pyeong : pyeongSel === 'custom' && pyeongCustom ? Number(pyeongCustom) : null;
  };
  // 견적서 비교 글의 제목은 자동(예: "34평 집 전체 견적 비교")
  const autoTitle = () => `${pyeongValue() ?? ''}평 ${scope === 'full' ? '집 전체' : '부분 공사'} 견적 비교`;
  const sendTitle = () => (report ? autoTitle() : title.trim());
  const sendTrades = () => (report && scope === 'full' ? ['전체 올수리'] : trades);

  /** 보내기 전 검사 — 문제가 있으면 안내 문장 */
  function problem(): string | null {
    if (report) {
      if (!photos.some((p) => p.status === 'done')) return '견적서 사진을 한 장 이상 올려 주세요';
      if (photos.some((p) => p.status === 'uploading')) return '사진을 올리는 중이에요';
      if (pyeongSel === 'custom' && pyeongCustom && !/^\d{1,3}$/.test(pyeongCustom)) return '평형은 숫자로 적어 주세요';
      if (!pyeongValue()) return '평형을 골라 주세요';
      if (!scope) return '공사 범위를 골라 주세요';
      if (scope === 'partial' && trades.length === 0) return '공정을 하나 이상 골라 주세요';
      if (notifyAvail.available) return notifyProblem(notifyNow);
      return null;
    }
    if (!category) return '말머리를 골라 주세요';
    if (kind === 'estimate' && !photos.some((p) => p.status === 'done')) return '견적서 사진을 한 장 이상 올려 주세요';
    if (photos.some((p) => p.status === 'uploading')) return '사진을 올리는 중이에요';
    if (title.trim().length < LIMITS.titleMin) return `제목을 ${LIMITS.titleMin}자 이상 적어 주세요`;
    if (trades.length === 0) return '공정을 하나 이상 골라 주세요';
    if (pyeongSel === 'custom' && pyeongCustom && !/^\d{1,3}$/.test(pyeongCustom)) return '평형은 숫자로 적어 주세요';
    if (notifyAvail.available) return notifyProblem(notifyNow);
    return null;
  }

  async function submit() {
    const p = problem();
    if (p) {
      setError(p);
      showAskToast(p);
      return;
    }
    setError('');
    setBusy(true);
    const opt = pyeongSel !== '' && pyeongSel !== 'custom' ? PYEONG_OPTIONS[Number(pyeongSel)] : null;
    try {
      const r = await fetch('/api/ask/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          category,
          title: sendTitle(),
          body: body.trim(),
          pyeong: pyeongValue(),
          type_code: opt ? opt.type : null,
          region: region || null,
          trades: sendTrades(),
          ...(showConsent ? { stats_consent: statsOk } : {}),
          photos: photos.filter((x) => x.status === 'done' && x.path).map((x) => x.path),
          from_slug: from,
          notify: notifyAvail.available ? notifyPayload(notifyNow) : null,
        }),
      });
      const d = (await r.json().catch(() => ({}))) as { slug?: string; error?: string; needNickname?: boolean };
      if (d.needNickname) {
        window.location.href = `/ask/nickname?next=${encodeURIComponent(selfUrl)}`;
        return;
      }
      if (!r.ok || !d.slug) throw new Error(d.error || '질문을 올리지 못했어요');
      trackBh('ask_submit', {
        place: report ? 'report' : category ?? 'none',
        photos: photos.filter((x) => x.status === 'done').length,
        from: from ? 'blog' : 'direct',
      });
      router.push(askHref(d.slug));
    } catch (e) {
      const msg = e instanceof Error ? e.message : '질문을 올리지 못했어요';
      setError(msg);
      showAskToast(msg);
      setBusy(false);
    }
  }

  const uploading = photos.some((p) => p.status === 'uploading');

  return (
    <>
      <main className="app form-page">
        <div className="sub">
          <Link href="/ask">
            <IcBack />
            물어보기
          </Link>
          <span>›</span>
          <span className="cur">질문하기</span>
        </div>
        <div className="bhead">
          <div className="eyebrow">{report ? '실제 견적과 비교' : '얼마드나 물어보기'}</div>
          <h1 className="t-page">{report ? '내 견적서 비교' : '무엇이 궁금하세요?'}</h1>
          {/* 형아 결정: "실시간 아님 · 5~10분" 강조색 알약 한 줄 + 오늘 남은 질문 */}
          <p className="ask-notice">실시간 답변이 아니에요 · 자료를 찾아 보느라 5~10분 걸려요</p>
          <AskQuotaLine quota={quota} />
        </div>

        {/* data-clarity-mask: 화면 이용 모습 도구(Clarity)에서 이 양식 안 글자·사진을 가린다(2026-12-23) */}
        <form
          className="form"
          data-clarity-mask="true"
          // 처음 손댄 순간(한 페이지뷰 한 번) — 질문 쓰기 시작
          onFocusCapture={() => {
            if (onceInView('ask_start')) trackBh('ask_start', { place: report ? 'report' : category ?? 'none', from: from ? 'blog' : 'direct' });
          }}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          aria-busy={!ready}
        >
          {/* 말머리(필수) — 네이버 카페식. ASK_CATEGORIES 에 한 줄 더하면 칩이 자동으로 늘어난다(견적서 비교는 고정이라 숨김) */}
          <div className="f" style={report ? { display: 'none' } : undefined}>
            <span className="lbl">
              말머리 <b>필수</b>
            </span>
            <div className="chips wrap" style={{ padding: 0 }} role="radiogroup" aria-label="말머리">
              {ASK_CATEGORIES.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  role="radio"
                  aria-checked={category === c.key}
                  className={`chip${category === c.key ? ' sel' : ''}`}
                  onClick={() => setCategory(c.key)}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {/* 블로그 글에서 넘어왔으면 글 맥락 칩 */}
          {from && fromTitle && (
            <div className="ctx">
              <div>
                <b>{fromTitle}</b>이 글을 보다가 왔어요 · 답변에 글 내용을 참고해요
              </div>
              <button
                type="button"
                onClick={() => {
                  setFrom(null);
                  showAskToast('글 연결을 뺐어요');
                }}
              >
                빼기
              </button>
            </div>
          )}

          {/* 사진 */}
          {/* 견적서 봐주세요를 고르면 사진 칸을 강조색 테두리로(사진 필수) */}
          <div className={`f${kind === 'estimate' ? ' f-emph' : ''}`}>
            <span className="lbl">
              {kind === 'estimate' ? '견적서 사진' : '사진'} <b>{kind === 'estimate' ? '필수' : '선택'}</b>
            </span>
            <div className="upload">
              {photos.map((p) => (
                <div key={p.key} className="has">
                  {p.preview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.preview} alt={p.name} />
                  ) : (
                    <span style={{ padding: 4, wordBreak: 'break-all' }}>{p.name}</span>
                  )}
                  {p.status !== 'done' && <span className="st">{p.status === 'uploading' ? '올리는 중' : '실패'}</span>}
                  <button type="button" className="x" onClick={() => removePhoto(p.key)} aria-label={`${p.name} 빼기`}>
                    ×
                  </button>
                </div>
              ))}
              {photos.length < LIMITS.photosMax && (
                <button type="button" onClick={() => fileRef.current?.click()}>
                  + 추가
                  <br />
                  최대 {LIMITS.photosMax}장
                </button>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/heic,image/heif,.heic,.heif"
              multiple
              hidden
              onChange={(e) => onPick(e.target.files)}
            />
          </div>

          {/* 제목(견적서 비교는 자동) */}
          <div className="f" style={report ? { display: 'none' } : undefined}>
            <label htmlFor="ask-title">
              제목 <b>필수</b>
            </label>
            <input
              id="ask-title"
              value={title}
              maxLength={LIMITS.titleMax}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={kind === 'estimate' ? '34평 도배+강마루 견적 580만원, 적정한가요?' : '욕실 두 개 덧방하면 보통 얼마예요?'}
            />
            <div className="cnt">
              {title.length} / {LIMITS.titleMax}
            </div>
          </div>

          {/* 평형 · 지역 */}
          <div className="two">
            <div className="f">
              <label htmlFor="ask-pyeong">
                평형{report && <b> 필수</b>}
              </label>
              <select id="ask-pyeong" value={pyeongSel} onChange={(e) => setPyeongSel(e.target.value)}>
                <option value="">선택</option>
                {PYEONG_OPTIONS.map((o, i) => (
                  <option key={o.type} value={String(i)}>
                    {o.pyeong}평 · {o.type}타입
                  </option>
                ))}
                <option value="custom">직접 입력</option>
              </select>
              {pyeongSel === 'custom' && (
                <input
                  style={{ marginTop: 8 }}
                  inputMode="numeric"
                  value={pyeongCustom}
                  onChange={(e) => setPyeongCustom(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  placeholder="평수(숫자)"
                  aria-label="평수 직접 입력"
                />
              )}
            </div>
            <div className="f">
              <label htmlFor="ask-region">지역</label>
              <select id="ask-region" value={region} onChange={(e) => setRegion(e.target.value)}>
                <option value="">선택</option>
                {REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 견적서 비교: 공사 범위 — 집 전체면 공정 칩 없이 "전체 올수리"로 보낸다 */}
          {report && (
            <div className="f">
              <span className="lbl">
                공사 범위 <b>필수</b>
              </span>
              <div className="ask-scope-pick" role="radiogroup" aria-label="공사 범위">
                {(
                  [
                    ['full', 'home', '집 전체'],
                    ['partial', 'wall', '부분'],
                  ] as const
                ).map(([k, icon, label]) => (
                  <button key={k} type="button" role="radio" aria-checked={scope === k} className={scope === k ? 'sel' : ''} onClick={() => setScope(k)}>
                    <SiseIcon name={icon} className="w-6 h-6" />
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 공정 */}
          <div className="f" style={report && scope !== 'partial' ? { display: 'none' } : undefined}>
            <span className="lbl">
              공정 <b>1개 이상</b>
            </span>
            <div className="chips wrap" style={{ padding: 0 }}>
              {(report ? REPORT_TRADES : TRADES).map((t) => (
                <button key={t} type="button" className={`chip${trades.includes(t) ? ' sel' : ''}`} aria-pressed={trades.includes(t)} onClick={() => toggleTrade(t)}>
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* 설명 */}
          <div className="f">
            <label htmlFor="ask-body">설명</label>
            <textarea id="ask-body" value={body} maxLength={LIMITS.bodyMax} onChange={(e) => setBody(e.target.value)} />
            {!report && <div className="hint">공사 범위 · 포함 항목 · 현장 상태를 적을수록 비교가 정확해져요</div>}
          </div>

          {/* 통계 동의(스위치 켜짐일 때) — 2026-12-22 형아 결정: 견적서 비교뿐 아니라 사진을 올리는 모든 질문에 보인다
              (작업자는 사진이 있으면 말머리와 상관없이 판독하므로). 처음 값은 켜 둠, 끄면 그 견적은 통계에 저장하지 않는다. */}
          {showConsent && (
            <div className={`f ask-notify${statsOk ? ' on' : ''}`}>
              <button type="button" role="switch" aria-checked={statsOk} className="an-row" onClick={() => setStatsOk(!statsOk)}>
                <SiseIcon name="chart" className="i" />
                <span className="an-t">금액 숫자만 통계에 보태기</span>
                <span className="an-sw" aria-hidden="true" />
              </button>
              <p className="an-note" style={{ marginTop: 8 }}>
                <SiseIcon name="lock" className="i" />
                이름 · 주소 · 연락처는 통계에 쓰지 않아요
              </p>
            </div>
          )}

          {/* 답변 알림 받기(선택) — 기능이 꺼져 있으면 안 보임 */}
          {notifyAvail.available && <AskNotifyField value={notifyNow} onChange={setNotify} />}

          {error && (
            <div className="err" role="alert">
              {error}
            </div>
          )}

          {/* 안내는 한 줄만(설명글 최소 원칙) */}
          <div className="notice">
            <span>질문 · 답 · 사진은 공개돼요 · 이름 · 전화번호는 적지 마세요</span>
          </div>
        </form>

        <aside className="aside">
          <div className="card pc-only" style={report ? { display: 'none' } : undefined}>
            <div className="ttl">이렇게 물으면 좋아요</div>
            <div className="rows" style={{ marginTop: 6 }}>
              <div style={{ padding: '4px 0 12px', fontSize: 15.5, fontWeight: 500 }}>
                견적서 사진 + 평형 + 공사 범위
                <small style={{ display: 'block', fontSize: 13, color: 'var(--ink-3)', fontWeight: 400, marginTop: 2 }}>항목별로 비교해 드려요</small>
              </div>
              <div style={{ padding: '12px 0 0', borderTop: '1px solid var(--line-2)', fontSize: 15.5, fontWeight: 500 }}>
                &quot;보통 얼마예요?&quot;도 괜찮아요
                <small style={{ display: 'block', fontSize: 13, color: 'var(--ink-3)', fontWeight: 400, marginTop: 2 }}>조건을 가정해서 범위로 답해요</small>
              </div>
            </div>
          </div>
        </aside>

        {/* 보내기 단추 — 모바일은 하단 탭 위에 떠 있고, PC는 양식 아래 */}
        <div className="cta">
          <button type="button" className="btn p" onClick={() => void submit()} disabled={busy || !ready || uploading || noQuota || !category}>
            {!category && !noQuota ? '말머리를 골라 주세요' : noQuota ? (quota?.globalLeft === 0 ? '오늘 접수 마감' : '오늘 질문을 다 썼어요') : busy ? '올리는 중…' : uploading ? '사진 올리는 중…' : report ? '올리기 · 5~10분 뒤 비교' : '질문 올리기 · 5~10분 뒤 답변'}
          </button>
        </div>
      </main>
    </>
  );
}
