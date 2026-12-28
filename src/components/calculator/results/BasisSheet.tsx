'use client';

// 계산 근거 화면 — 결과의 "올수리 견적 N장 기준" 알약을 누르면 뜬다.
// 무엇으로 계산했는지(견적 수·수집 기간·검증 오차)와 묶음마다 실제 견적을 반영했는지/기존 단가인지를 보여 준다.
// 숫자는 전부 단가표(pricebook.json)와 검증 파일(validation.json)에서 읽는다 — 화면에 숫자를 직접 적지 않는다.
import Link from 'next/link';
import { pricebook, validation } from '@/lib/calc-v2/pricebook';
import type { Group } from '@/lib/calc-v2/types';
import CalcIcon from '../icons';

/** 묶음의 값이 어디서 왔는지 꼬리표 */
function tagOf(group: Group): { text: string; cls: string } {
  if (group.table) return { text: '업체 단가표', cls: 'bg-amber/10 text-amber' }; // 시스템 에어컨(2026-12-22)
  const kinds = [group.totalSource, ...(group.choice?.options.map(o => o.source) ?? []), ...group.extras.map(x => x.source), ...group.qty.map(q => q.source)]
    .filter(Boolean)
    .map(s => s!.kind);
  if (kinds.every(k => k === 'kept')) return { text: '기존 단가', cls: 'bg-gray-100 text-gray-500' };
  return { text: '견적 반영', cls: 'bg-safe/10 text-safe' };
}

const ym = (d: string) => `${d.slice(0, 4)}.${Number(d.slice(5, 7))}`;

/** 평형 → 같은 평형대 올수리 실제 견적 비교 페이지(20·30평대만 있음, 그 밖은 모아 보기) — 2026-12-22 */
const siseHref = (area?: number) =>
  area && area >= 20 && area < 30 ? '/sise/full-remodel-20py' : area && area >= 30 && area < 40 ? '/sise/full-remodel-30py' : '/sise';

export default function BasisSheet({ onClose, area }: { onClose: () => void; area?: number }) {
  const c = pricebook.meta.counts;
  const row = 'flex items-center justify-between h-9 text-[13px]';
  return (
    <div className="fixed inset-0 z-50 m-0! flex items-end sm:items-center justify-center bg-black/40" onClick={onClose}>
      <div
        className="bg-white w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-5 space-y-4"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-label="계산 근거"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-brown">계산 근거</h3>
          <button onClick={onClose} aria-label="닫기" className="tap-44 text-gray-400 hover:text-gray-600"><CalcIcon name="close" size={18} /></button>
        </div>

        <div>
          <div className={row}><span className="text-gray-600">올수리 견적</span><b className="text-brown">{c.clean.toLocaleString('ko-KR')}장 · {c.cleanHomes.toLocaleString('ko-KR')}집</b></div>
          <div className={row}><span className="text-gray-600">견적 수집 기간</span><b className="text-brown">{ym(pricebook.meta.period[0])} ~ {ym(pricebook.meta.period[1])}</b></div>
          <div className={`${row} border-t border-gray-100`}><span className="text-gray-600">공정을 알 때 중앙 오차율</span><b className="text-brown">{validation.known.medianError.toFixed(1)}%</b></div>
          <div className={row}><span className="text-gray-600">평형·창호만 알 때 중앙 오차율</span><b className="text-brown">{validation.first.medianError.toFixed(1)}%</b></div>
          <p className="text-[10px] text-gray-400">공정 확인 검증 {validation.known.n}장 · 평형·창호만 쓴 검증 {validation.first.n}장</p>
          {/* 실제 견적 비교로 이어지는 두 줄(2026-12-22): 오차를 잰 방법 / 같은 평형대 올수리 실제 견적 */}
          <Link href="/sise/about" className={`${row} border-t border-gray-100 text-gray-600 hover:text-brown`}>
            <span>오차는 어떻게 쟀나</span>
            <CalcIcon name="chev" size={12} />
          </Link>
          <Link href={siseHref(area)} className={`${row} text-gray-600 hover:text-brown`}>
            <span>실제 견적 비교{siseHref(area) !== '/sise' ? ` · ${siseHref(area).includes('20py') ? '20' : '30'}평대 올수리` : ''} (부가세 별도)</span>
            <CalcIcon name="chev" size={12} />
          </Link>
        </div>

        <div>
          <p className="text-xs font-bold text-brown mb-1">공정별 계산 기준</p>
          <ul>
            {pricebook.groups.map(g => {
              const t = tagOf(g);
              return (
                <li key={g.id} className="grid grid-cols-[24px_1fr_56px_64px] items-center gap-2 h-10 border-t border-gray-50 first:border-t-0">
                  <CalcIcon name={g.icon} size={18} className="text-brown" />
                  <span className="text-[13px] font-medium text-gray-700 truncate">{g.label}</span>
                  <span className="text-[11px] text-gray-400 text-right tabular-nums">{g.table ? '2종' : `${g.n.toLocaleString('ko-KR')}건`}</span>
                  <span className={`text-[10px] font-bold text-center rounded-full py-1 ${t.cls}`}>{t.text}</span>
                </li>
              );
            })}
          </ul>
        </div>

        <p className="text-[11px] text-gray-400 leading-relaxed bg-cream rounded-xl p-3">
          공과잡비·이윤 등은 별도 기재액 기준으로 공사비의 {(pricebook.meta.overheadRate * 100).toFixed(1)}%를, 부가세는 10%를 더했어요.
          계약 전 견적으로 계산한 예산 참고값이고, 공사 범위·자재·업체에 따라 달라집니다. 공사 중 추가 비용은 들어 있지 않아요.
        </p>
      </div>
    </div>
  );
}
