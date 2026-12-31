// 자체 Auth(Phase 8, §17·§18). 비밀번호 해시·세션 토큰·인증/재설정 토큰을 **직접 설계하지 않는다** —
// 검증된 라이브러리(better-auth)가 만들고 검증하며, 우리는 정책만 정한다.
//
// 정책:
//   · 이메일 확인 전에는 로그인이 열리지 않는다(requireEmailVerification) — 계정 연결(identity.ts)의 전제이기도 하다
//   · 세션은 웹(쿠키)과 iOS(bearer)가 함께 쓴다(§70) — bearer 플러그인이 Authorization 헤더를 받아 준다
//   · rate limit은 DB 저장소(§66) — 재시작에도 유지된다. 메일 반복 발송은 따로 쿨다운으로 막는다(§67)
//   · 메일은 교체 가능한 어댑터로 주입한다(§21) — 이 파일은 SMTP를 모른다
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { bearer } from 'better-auth/plugins/bearer';
import { oneTimeToken } from 'better-auth/plugins/one-time-token';
import type { SocialProviders } from './socialProviders';

import type { Db } from '../infrastructure/database/db';
import type { MailService } from '../infrastructure/mail/types';
import { CLIENT_ADDRESS_HEADER } from './clientAddress';
import {
  authAccount, authRateLimit, authSession, authUser, authVerification
} from '../infrastructure/database/schema';

export interface BetterAuthOptions {
  db: Db;
  mail: MailService;
  /** 서명·암호화 비밀(§57). 없으면 만들지 않는다 — 조용히 약한 기본값을 쓰지 않는다 */
  secret: string;
  baseURL: string;
  /** 브라우저에서 이 API를 부르는 출처(§72). `*`를 쓰지 않는다 */
  trustedOrigins?: string[];
  /**
   * 메일 속 링크가 **사람이 도착할 곳**. API 호스트에는 화면이 없다 — 기본값(baseURL)으로 두면
   * 확인·재설정 링크가 빈 페이지로 떨어진다(2026-09-04에 실제로 그랬다: `.../?error=INVALID_TOKEN`).
   */
  webBaseURL: string;
  socialProviders?: SocialProviders;
}

/**
 * better-auth가 만든 확인 링크의 도착지를 웹으로 바꾼다.
 * 토큰 검증은 그대로 better-auth의 엔드포인트가 하고(그래야 email_verified가 올라간다), 그 뒤 이동만 웹으로.
 */
export function withWebCallback(url: string, webBaseURL: string): string {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set('callbackURL', `${webBaseURL.replace(/\/+$/, '')}/#verified=1`);
    return parsed.toString();
  } catch {
    return url;   // 모양이 예상과 다르면 라이브러리가 준 것을 그대로 쓴다
  }
}

/** 재설정은 웹이 새 비밀번호를 받아야 한다 — 링크를 웹으로 직접 보낸다(토큰은 웹이 API로 되돌려준다) */
export function resetLink(token: string, webBaseURL: string): string {
  return `${webBaseURL.replace(/\/+$/, '')}/#reset=${encodeURIComponent(token)}`;
}

export function createBetterAuth(opts: BetterAuthOptions) {
  return betterAuth({
    secret: opts.secret,
    baseURL: opts.baseURL,
    basePath: '/api/auth',
    trustedOrigins: [...(opts.trustedOrigins ?? []), ...(opts.socialProviders?.apple ? ['https://appleid.apple.com'] : [])],
    database: drizzleAdapter(opts.db, {
      provider: 'pg',
      schema: {
        auth_user: authUser,
        auth_session: authSession,
        auth_account: authAccount,
        auth_verification: authVerification,
        auth_rate_limit: authRateLimit
      }
    }),
    user: { modelName: 'auth_user' },
    session: { modelName: 'auth_session' },
    account: { modelName: 'auth_account', accountLinking: { enabled: true, trustedProviders: [], requireLocalEmailVerified: true } },
    socialProviders: opts.socialProviders ?? {},
    verification: { modelName: 'auth_verification' },
    emailAndPassword: {
      enabled: true,
      // 확인되지 않은 이메일로는 로그인할 수 없다 — 남의 이메일로 가입해 그 사람의 여행을 가져가는 길을 막는다
      requireEmailVerification: true,
      // 재설정하면 그 전에 열린 세션을 모두 끝낸다 — 비밀번호를 바꾸는 이유가 대개 '누가 들어왔을지 모른다'인데,
      // 끄면 잃어버린 기기·훔친 토큰이 새 비밀번호와 상관없이 그대로 살아 있었다(쓰는 동안은 만료도 늘어난다)
      revokeSessionsOnPasswordReset: true,
      // ⚠️ 라이브러리가 준 url이 아니라 **웹 주소**로 보낸다 — 새 비밀번호를 받는 화면은 웹에만 있다
      sendResetPassword: async ({ user, token }) => { await opts.mail.sendPasswordReset(user.email, resetLink(token, opts.webBaseURL)); }
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, url }) => { await opts.mail.sendVerificationEmail(user.email, withWebCallback(url, opts.webBaseURL)); }
    },
    // iOS는 쿠키를 쓰지 않는다 — Authorization: Bearer <session token>으로 같은 세션을 쓴다(§70)
    // requireSignature: `<token>.<서명>`(set-auth-token 헤더)만 받는다. 끄면 DB의 auth_session.token(서명 없는 원문)이
    // 그대로 bearer가 되어, DB 사본(백업)이 새는 순간 모든 세션이 넘어간다. 실시간 사이드카(sessionTokenVerifier)는
    // 이미 서명을 요구한다 — 같은 토큰을 두 곳이 다른 기준으로 받지 않는다.
    // ⚠️ 클라이언트는 언제나 set-auth-token 헤더(웹 auth.js·iOS AuthStore)나 그 값을 담은 교환 응답(socialHandoff)을
    //    저장한다. 응답 본문의 `token`은 서명이 없다 — 그걸 저장하는 클라이언트를 만들면 그 사람은 로그인이 안 된다.
    plugins: [bearer({ requireSignature: true }), oneTimeToken({ expiresIn: 1, storeToken: 'hashed', disableClientRequest: true })],
    rateLimit: { enabled: true, storage: 'database', modelName: 'auth_rate_limit' },
    // 요청 제한의 키가 되는 주소는 라우트가 정규화한 단일 헤더에서만 읽는다(`clientAddress.ts`) — 기본값(X-Forwarded-For)은
    // 프록시를 두 번 지나면 건너뛰어져 모든 사용자가 한 묶음이 됐다.
    advanced: { ipAddress: { ipAddressHeaders: [CLIENT_ADDRESS_HEADER] } }
  });
}

export type BetterAuthInstance = ReturnType<typeof createBetterAuth>;
