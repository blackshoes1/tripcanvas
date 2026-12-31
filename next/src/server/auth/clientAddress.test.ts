import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { describe, expect, it } from 'vitest';

import { MIGRATIONS_FOLDER } from '../infrastructure/database/migrationsPath';
import * as schema from '../infrastructure/database/schema';
import { createBetterAuth } from './betterAuth';
import { CLIENT_ADDRESS_HEADER, proxiedClientAddress, withClientAddress } from './clientAddress';

describe('자체 Auth 요청 제한의 클라이언트 주소', () => {
  it('마지막 프록시가 붙인 주소만 쓰고, 클라이언트가 보낸 같은 이름의 헤더는 지운다', async () => {
    const h = (xff?: string, extra: Record<string, string> = {}) => new Headers({ ...(xff ? { 'x-forwarded-for': xff } : {}), ...extra });
    expect(proxiedClientAddress(h('1.2.3.4, 203.0.113.9'))).toBe('203.0.113.9');
    expect(proxiedClientAddress(h('203.0.113.9'))).toBe('203.0.113.9');
    expect(proxiedClientAddress(h())).toBeNull();

    const forged = withClientAddress(new Request('https://api.test/api/auth/sign-in/email', {
      method: 'POST', headers: h('9.9.9.9, 203.0.113.9', { [CLIENT_ADDRESS_HEADER]: '9.9.9.9', 'content-type': 'application/json' }),
      body: '{"a":1}'
    }));
    expect(forged.headers.get(CLIENT_ADDRESS_HEADER)).toBe('203.0.113.9');
    expect(await forged.text()).toBe('{"a":1}');   // 본문은 그대로 넘어간다
    const bare = withClientAddress(new Request('https://api.test/x', { headers: { [CLIENT_ADDRESS_HEADER]: '9.9.9.9' } }));
    expect(bare.headers.get(CLIENT_ADDRESS_HEADER)).toBeNull();
  });

  it('프록시를 두 번 지난 요청도 주소마다 따로 센다 — 한 사람이 모든 사용자의 로그인을 막지 못한다', async () => {
    const client = new PGlite();
    try {
      const db = drizzle(client, { schema });
      await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
      const baseURL = 'https://api.test';
      const auth = createBetterAuth({ db, baseURL, webBaseURL: 'https://web.test',
        secret: 'test-secret-at-least-32-characters-long!!',
        mail: { async sendVerificationEmail() {}, async sendPasswordReset() {} } });
      const signIn = (xff: string) => auth.handler(withClientAddress(new Request(`${baseURL}/api/auth/sign-in/email`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': xff },
        body: JSON.stringify({ email: 'nobody@example.com', password: 'wrong-password-123' })
      })));
      // 공격자: 앞쪽 항목을 바꿔 가며 보내도 마지막 홉(자기 주소)으로 세어져 제한에 걸린다
      const attacker: number[] = [];
      for (let i = 0; i < 8; i++) attacker.push((await signIn(`10.0.0.${i}, 198.51.100.7`)).status);
      expect(attacker).toContain(429);
      // 다른 주소의 사용자는 그 묶음에 들어가지 않는다 — 전에는 둘 다 'IP 없음' 한 묶음이었다
      expect((await signIn('172.16.0.1, 203.0.113.9')).status).not.toBe(429);
    } finally {
      await client.close();
    }
  }, 30_000);
});
