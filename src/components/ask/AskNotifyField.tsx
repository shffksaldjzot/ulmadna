// ──────────────────────────────────────────────
// 물어보기 — 질문 쓰기 화면의 "답변 알림 받기" 칸 (2026-12-22)
//
//   - 기본 꺼짐. 켜면 휴대폰 번호 칸 + 자물쇠 한 줄("알림에만 · 30일 뒤 삭제")이 나온다.
//   - 서버(/api/ask/notify)가 available:false 면 칸 자체를 그리지 않는다(스위치·표가 없을 때).
//   - 카카오 동의 번호가 있으면 가린 번호를 자리표시로 보여 주고, 비워 두면 그 번호를 쓴다(useAccount).
//   - 꾸미기는 이 파일 옆 ask-notify.css 하나(ask.css 는 다른 작업과 겹치지 않게 안 건드림).
// ──────────────────────────────────────────────
'use client';

import { useEffect, useState } from 'react';
import { formatPhoneInput, normalizeKrMobile } from '@/lib/ask/phone';
import './ask-notify.css';

export interface NotifyValue {
  on: boolean;
  phone: string; // 입력 모양 그대로("010-1234-5678")
  accountPhone: string | null; // 가린 카카오 번호
}

/** 보낼 값으로 바꾸기 — 꺼져 있거나 기능이 없으면 null */
export function notifyPayload(v: NotifyValue): { on: true; phone?: string; useAccount?: true } | null {
  if (!v.on) return null;
  const digits = v.phone.replace(/\D/g, '');
  if (!digits && v.accountPhone) return { on: true, useAccount: true };
  return { on: true, phone: digits };
}

/** 보내기 전 검사 문장(문제 없으면 null) */
export function notifyProblem(v: NotifyValue): string | null {
  if (!v.on) return null;
  const digits = v.phone.replace(/\D/g, '');
  if (!digits && v.accountPhone) return null;
  if (!digits) return '알림 받을 휴대폰 번호를 적어 주세요';
  if (!normalizeKrMobile(digits)) return '휴대폰 번호를 확인해 주세요';
  return null;
}

/** 칸을 보여 줄지 + 카카오 번호(가린 모양) 받아 오기 */
export function useNotifyAvailability(enabled: boolean): { available: boolean; accountPhone: string | null } {
  const [st, setSt] = useState<{ available: boolean; accountPhone: string | null }>({ available: false, accountPhone: null });
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetch('/api/ask/notify', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { available?: boolean; accountPhone?: string | null } | null) => {
        if (alive && d) setSt({ available: d.available === true, accountPhone: typeof d.accountPhone === 'string' ? d.accountPhone : null });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled]);
  return st;
}

function IcBell() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </svg>
  );
}
function IcLock() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export default function AskNotifyField({ value, onChange }: { value: NotifyValue; onChange: (v: NotifyValue) => void }) {
  return (
    <div className={`f ask-notify${value.on ? ' on' : ''}`}>
      <button type="button" role="switch" aria-checked={value.on} className="an-row" onClick={() => onChange({ ...value, on: !value.on })}>
        <IcBell />
        <span className="an-t">답변 알림 받기</span>
        {/* 카카오톡으로 온다는 표시 — 글자 대신 노란 말풍선 */}
        <span className="an-kakao" title="카카오톡">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 5c-4.7 0-8.5 2.9-8.5 6.5 0 2.3 1.6 4.3 3.9 5.5l-.9 3.3 3.8-2.5c.6.1 1.1.1 1.7.1 4.7 0 8.5-2.9 8.5-6.4S16.7 5 12 5z" />
          </svg>
        </span>
        <span className="an-sw" aria-hidden="true" />
      </button>
      {value.on && (
        <div className="an-body">
          <input data-clarity-mask="true"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            aria-label="알림 받을 휴대폰 번호"
            placeholder={value.accountPhone ?? '010-0000-0000'}
            value={value.phone}
            onChange={(e) => onChange({ ...value, phone: formatPhoneInput(e.target.value) })}
          />
          <p className="an-note">
            <IcLock />
            알림에만 써요 · 30일 뒤 삭제
          </p>
        </div>
      )}
    </div>
  );
}
