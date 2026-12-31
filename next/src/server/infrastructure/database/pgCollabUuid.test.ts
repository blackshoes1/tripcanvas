import { describe, expect, it } from 'vitest';

import { uuidLiteral } from './pgCollabRepository';

describe('협업 조회에 글자로 들어가는 id', () => {
  it('UUID 모양만 통과한다 — 그 밖의 값은 SQL 본문이 되기 전에 던진다', () => {
    const id = '00000000-0000-4000-8000-00000000000a';
    expect(uuidLiteral(id)).toBe(id);
    for (const bad of ["x' or true) --", `${id}' or '1'='1`, '', ' ' + id, id + '\n']) {
      expect(() => uuidLiteral(bad)).toThrow();
    }
    expect(() => uuidLiteral(undefined as unknown as string)).toThrow();
  });
});
