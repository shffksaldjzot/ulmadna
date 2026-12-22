import { isKakaoBlocked } from '@/lib/members/server'; // 차단 확인
import NextAuth from 'next-auth';
import Kakao from 'next-auth/providers/kakao';
import Credentials from 'next-auth/providers/credentials';
import { captureAuthError } from './authDiag';
// 아이디 회원(익명 가입) 로그인 — 2026년 10월 03일 추가
import { adminOrNull } from './ask/server';
import { checkPassword, findUserByLogin, sessionIdOf } from './account/users';
import { clear, hit, peek, sleep } from './account/rateLimit';
import { normalizeEmail, normalizeUsername } from './account/validate';
// 회원 명부(members 표) — 로그인 성공 때 한 번 기록 (2026년 10월 27일 추가)
import { memberIdFromToken, onJwt } from './members/callbacks';
import { recordLogin } from './members/server';
// 답변 알림 번호 기본값(추가 안, ASK_KAKAO_PHONE=1 일 때만 동작 — 기본 꺼짐) 2026-12-22
import { rememberKakaoPhone } from '@/server/notify/askNotify';

// 로그인 실패 제한: 같은 아이디(또는 이메일)로 10분 동안 5번 틀리면 잠시 막는다
const LOGIN_FAIL_LIMIT = 5;
const LOGIN_FAIL_WINDOW = 10 * 60;

// 환경변수에서 카카오 열쇠를 읽어온다 (앞뒤 공백 제거 — 복붙 실수 방지)
const KAKAO_ID = (process.env.KAKAO_CLIENT_ID || '').trim();
const KAKAO_SECRET = (process.env.KAKAO_CLIENT_SECRET || '').trim();

export const { handlers, signIn, signOut, auth } = NextAuth({
  trustHost: true,
  providers: [
    Kakao({
      clientId: KAKAO_ID,
      // 카카오 개발자 콘솔에서 "Client Secret 사용 안함"으로 둔 경우를 대비.
      // 값이 비어 있으면 client_secret 방식 자체를 끄고(none) 보낸다.
      // (빈 문자열을 그대로 넘기면 라이브러리가 콜백 단계에서 통째로 터진다)
      clientSecret: KAKAO_SECRET,
      checks: ['state'],
      ...(KAKAO_SECRET ? {} : { client: { token_endpoint_auth_method: 'none' as const } }),
    }),
    // ── 아이디(또는 이메일) + 비밀번호 로그인 ──
    // 세션 회원 번호는 "user:<uuid>" — 카카오 회원 번호(숫자)와 절대 섞이지 않게 앞에 user: 를 붙인다.
    // 실패 이유는 구분하지 않는다(아이디가 없든 비밀번호가 틀리든 똑같이 실패 → 화면도 한 줄 안내).
    Credentials({
      id: 'credentials',
      name: '아이디',
      credentials: { login: {}, password: {} },
      async authorize(raw) {
        const login = typeof raw?.login === 'string' ? raw.login.trim() : '';
        const password = typeof raw?.password === 'string' ? raw.password : '';
        if (!login || !password || password.length > 64) return null;
        const key = `login:${login.includes('@') ? normalizeEmail(login) : normalizeUsername(login)}`;
        // 이미 10분 안에 5번 틀렸으면 비밀번호를 보지도 않고 거절
        if ((await peek(key)) >= LOGIN_FAIL_LIMIT) {
          await sleep(800);
          return null;
        }
        const user = await findUserByLogin(login);
        const ok = !!user && user.status === 'active' && (await checkPassword(password, user.password_hash));
        if (!ok || !user) {
          await hit(key, LOGIN_FAIL_WINDOW);
          await sleep(800); // 틀리면 일부러 늦게 답한다(마구 맞혀 보기 방지)
          return null;
        }
        await clear(key);
        // 마지막 로그인 시각 기록(실패해도 로그인엔 영향 없음)
        try {
          await adminOrNull()?.from('ask_users').update({ last_login_at: new Date().toISOString() }).eq('id', user.id);
        } catch {
          /* 무시 */
        }
        return { id: sessionIdOf(user.id), name: user.nickname };
      },
    }),
  ],
  pages: {
    signIn: '/login',
    // 오류가 나면 영어 500 화면 대신 우리 한글 로그인 화면으로 보낸다
    error: '/login',
  },
  // 로그인 도중 오류가 나면 원인을 붙잡아둔다 (실제 저장은 라우트에서)
  logger: {
    error(error) {
      captureAuthError(error);
      console.error('[auth][error]', error);
    },
    warn() {},
    debug() {},
  },
  callbacks: {
    // 로그인 순간(trigger 'signIn')에만 회원 명부에 한 줄 기록(첫 로그인=새 줄, 다음부터=시각·횟수만).
    // 기록이 실패하거나 2.5초 넘게 걸려도 로그인은 그대로 진행된다(onJwt 안에서 오류·지연을 삼킴).
    // 기록에 성공하면 명부의 회원 번호를 token.mid 에 담아 둔다.
    // 차단된 카카오 회원은 로그인 자체를 막는다(관리자 회원 화면의 차단 단추, 2026-10-28). 아이디 회원은 위 authorize 에서 이미 막힘.
    async signIn({ account }) {
      if (account?.provider === 'kakao' && (await isKakaoBlocked(account.providerAccountId))) return false;
      return true;
    },
    async jwt(params) {
      // 2026-10-28 버그 수리: 카카오는 로그인마다 무작위 번호가 sub 에 들어가 다시 로그인하면 닉네임·저장 견적·내 글을 못 찾았다.
      // 바뀌지 않는 카카오 회원 번호(providerAccountId)로 고정한다. 아이디 회원은 원래대로.
      if (params.account?.provider === 'kakao' && params.account.providerAccountId) {
        params.token.sub = `kakao:${params.account.providerAccountId}`;
        await rememberKakaoPhone(adminOrNull(), params.token.sub, params.profile);
      }
      return (await onJwt(params, recordLogin)) as typeof params.token;
    },
    session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
      }
      // 명부 회원 번호(의미 없는 무작위 번호) — 닉네임 정하기·탈퇴 때 명부 줄을 찾는 데 쓴다
      const memberId = memberIdFromToken(token);
      if (session.user && memberId) {
        (session.user as { memberId?: string }).memberId = memberId;
      }
      return session;
    },
  },
});
