// 개인정보처리방침 페이지.
//
// 2026-09-15 디자인 통일 작업: 공용 틀(SiteHeader·Container·SiteFooter)로 교체.
// 법률 문구는 한 글자도 바꾸지 않았고, 색·글자크기 클래스만 공용 토큰으로 맞췄다.
// 2026-12-22(2차): 물어보기 견적서 금액 숫자의 통계 사용(수집 항목·목적) 추가 — 끄는 칸은 /ask/new.
// 2026-12-22: 물어보기 답변 알림(선택) 휴대폰 번호 수집·목적·보관 기간·처리 위탁 추가(운영자 승인 문안 docs/답변알림톡_20261222/처리방침_추가문안.md).
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import Container from '@/components/layout/Container';
import BusinessInfo from '@/components/layout/BusinessInfo';
// Clarity 문단은 lib/clarity.ts 의 ID 가 채워져 실제로 켜졌을 때만 보인다(2026-12-23)
import { CLARITY_ON } from '@/lib/clarity';

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <Container as="main">
        {/* max-w-3xl로 폭만 제한하고 mx-auto는 쓰지 않는다 — 왼쪽 시작선을 Container(로고)와 맞추기 위함 */}
        <div className="max-w-3xl py-12">
          <h1 className="t-page text-ink mb-8">개인정보처리방침</h1>

          <div className="bg-surface rounded-card p-6 lg:p-8 border border-line space-y-6 t-body text-ink-2 leading-relaxed">
            <section>
              <h2 className="t-section text-ink mb-2">1. 개인정보 수집 항목</h2>
              <p>얼마드나는 최소한의 개인정보만 수집합니다.</p>
              <ul className="list-disc pl-5 mt-2 space-y-1">
                <li><strong>비회원:</strong> 개인정보를 일절 수집하지 않습니다. 견적 계산, PDF/엑셀 다운로드, 카카오톡 공유 모두 개인정보 없이 이용 가능합니다.</li>
                <li><strong>카카오 로그인 회원:</strong> 카카오 계정 닉네임(이름), 카카오 고유 ID만 수집합니다. 이메일, 주소 등은 수집하지 않습니다. 전화번호는 답변 알림을 신청한 경우에만 수집합니다.</li>
                {/* 2026-10-28 회원 명부 도입에 따라 추가 — 로그인 기록 보관 */}
                <li><strong>로그인 기록(공통):</strong> 사이트 닉네임, 카카오 닉네임(이름), 첫·마지막 로그인 시각, 로그인 횟수, 로그인 수단을 보관합니다. 카카오 고유 ID는 원래 값 대신 되돌릴 수 없게 변환한 값으로 보관합니다.</li>
                {/* 2026년 10월 03일: 아이디 회원가입(익명 가입) 추가에 따른 항목 */}
                <li><strong>아이디 가입 회원:</strong> 아이디, 비밀번호(암호화하여 저장 — 원문은 저장하지 않음), 비밀번호 힌트, 닉네임을 수집합니다. 이메일은 비밀번호 찾기용으로 본인이 선택한 경우에만 수집합니다. 실명은 받지 않습니다. 전화번호는 답변 알림을 신청한 경우에만 받습니다. 탈퇴 시 즉시 삭제됩니다.</li>
                {/* 2026-12-22: 답변 알림(선택) */}
                <li><strong>답변 알림 신청 회원(선택):</strong> 물어보기에 질문을 올리면서 &quot;답변 알림 받기&quot;를 켠 경우에만 휴대폰 번호를 수집합니다. 켜지 않으면 수집하지 않습니다.</li>
                {/* 2026-12-22(2차): 물어보기 견적 통계 사용 안내(형아 결정 — 사실만, 기본 켜짐·끄면 저장 안 함) */}
                <li><strong>물어보기에 올린 견적서:</strong> 견적서 사진에서 읽은 공사 금액 숫자(공정·항목별 금액)와 평형·지역(시·도)을 견적 통계에 씁니다. 이름·주소·연락처는 통계에 쓰지 않습니다. 질문을 올릴 때 &quot;금액 숫자만 통계에 보태기&quot;를 끄면 그 견적은 통계에 저장하지 않습니다.</li>
              </ul>
            </section>

            <section>
              <h2 className="t-section text-ink mb-2">2. 수집 목적</h2>
              <ul className="list-disc pl-5 space-y-1">
                <li>견적 저장 및 불러오기 기능 제공</li>
                <li>저장된 견적 비교 기능 제공</li>
                <li>물어보기 게시판 질문·댓글 작성, 로그인 및 비밀번호 찾기(아이디 가입 회원)</li>
                <li>실제 견적 비교·견적 계산기 기준 금액 등 누구의 견적인지 드러나지 않는 통계 작성(물어보기에 올린 견적서의 금액 숫자)</li>
                <li>회원 수 집계, 부정 이용(도배·광고성 글 등) 방지를 위한 이용 제한, 회원 문의 대응</li>
                <li>물어보기 질문에 답변이 등록되었을 때 카카오 알림톡(실패 시 문자)으로 알려 드리기 위해 휴대폰 번호를 사용합니다. 다른 안내·광고에는 쓰지 않습니다.</li>
              </ul>
            </section>

            <section>
              <h2 className="t-section text-ink mb-2">3. 보유 및 이용 기간</h2>
              <p>회원 탈퇴 시 즉시 삭제됩니다. 저장된 견적 데이터도 함께 삭제됩니다. 로그인 기록은 닉네임·이름·변환된 고유 ID를 탈퇴 즉시 지우고, 누구인지 알 수 없는 가입·탈퇴 시각만 회원 수 통계용으로 남깁니다.</p>
              <p className="mt-2">답변 알림용 휴대폰 번호는 알림을 보낸 날부터 30일이 지나면 지웁니다. 답변이 달리지 않은 경우에도 신청일부터 60일이 지나면 지웁니다. 회원 탈퇴 시에는 즉시 지웁니다.</p>
            </section>

            <section>
              <h2 className="t-section text-ink mb-2">4. 제3자 제공</h2>
              <p>수집된 개인정보는 제3자에게 제공하지 않습니다.</p>
            </section>

            <section>
              <h2 className="t-section text-ink mb-2">5. 개인정보 처리 위탁</h2>
              <p>답변 알림을 신청한 경우에만, 알림 발송을 위해 아래 업체에 처리를 맡깁니다.</p>
              <div className="overflow-x-auto mt-2">
                <table className="w-full text-left t-sub border border-line">
                  <thead>
                    <tr className="bg-bg">
                      <th className="px-3 py-2 border-b border-line">받는 업체</th>
                      <th className="px-3 py-2 border-b border-line">맡기는 일</th>
                      <th className="px-3 py-2 border-b border-line">넘기는 항목</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="px-3 py-2 border-b border-line">(주)솔라피</td>
                      <td className="px-3 py-2 border-b border-line">카카오 알림톡·문자 발송 대행</td>
                      <td className="px-3 py-2 border-b border-line">휴대폰 번호, 알림 내용(질문 제목)</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2">(주)카카오</td>
                      <td className="px-3 py-2">카카오 알림톡 전달</td>
                      <td className="px-3 py-2">휴대폰 번호, 알림 내용</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <section>
              <h2 className="t-section text-ink mb-2">6. 쿠키 및 분석 도구</h2>
              <ul className="list-disc pl-5 space-y-1">
                <li><strong>Google Analytics 4:</strong> 익명의 방문 통계(페이지뷰, 체류시간 등)를 수집합니다. 개인을 식별하지 않습니다.</li>
                {/* 2026-12-23 행동 측정 추가에 따라 사실대로 보탬 */}
                <li><strong>이용 행태(Google Analytics 4):</strong> 누른 단추, 계산기에서 켜고 끈 항목, 글의 어느 부분을 얼마나 오래 봤는지 같은 방문 기록·이용 행태도 Google Analytics로 봅니다. 금액·평형은 구간으로만 보내고, 입력한 글자와 올린 사진은 보내지 않습니다.</li>
                {CLARITY_ON && (
                  <li><strong>Microsoft Clarity:</strong> 화면 이용 모습(누른 곳, 내린 깊이, 화면 움직임)을 봅니다. 입력한 글자와 올린 사진은 가려서 수집합니다.</li>
                )}
                <li><strong>카카오 SDK:</strong> 카카오톡 공유 기능을 위해 사용됩니다.</li>
              </ul>
            </section>

            <section>
              <h2 className="t-section text-ink mb-2">7. 이용자의 권리</h2>
              <ul className="list-disc pl-5 space-y-1">
                <li>사이트의 회원 탈퇴 기능으로 탈퇴하면 저장된 모든 데이터가 삭제됩니다.</li>
                <li>개인정보 관련 문의: cs870@naver.com</li>
              </ul>
            </section>

            <section>
              <h2 className="t-section text-ink mb-2">8. 개인정보 보호책임자</h2>
              <p>성명: 김지환<br/>이메일: cs870@naver.com</p>
            </section>

            <div className="pt-4 border-t border-line space-y-2">
              <p className="t-sub text-ink-2">시행일: 2026년 12월 23일 (개정, 이전 2026년 12월 22일 · 2026년 10월 28일 · 2026년 4월 6일)</p>
              <BusinessInfo />
            </div>
          </div>
        </div>
      </Container>
      <SiteFooter />
    </>
  );
}

// [검색 색인 — 2026년 11월 09일] 정본 주소 지정(변형 주소 중복 방지)
export const metadata = { alternates: { canonical: 'https://ulmadna.com/privacy' } };
