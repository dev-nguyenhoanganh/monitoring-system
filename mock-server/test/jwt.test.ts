import { describe, expect, it } from 'vitest';
import { signJwt, verifyJwt } from '../src/auth/jwt';

const claims = { sub: 'U1', username: 'u', roles: ['ADMIN' as const], factoryIds: ['F1'], iat: 1000, exp: 2000 };

describe('jwt', () => {
  it('verify được token vừa ký', () => {
    const token = signJwt(claims, 's');
    expect(verifyJwt(token, 's', 1500)).toEqual({ ok: true, claims });
  });

  it('từ chối token hết hạn, sai chữ ký, sai format', () => {
    const token = signJwt(claims, 's');
    expect(verifyJwt(token, 's', 2000)).toEqual({ ok: false, reason: 'EXPIRED' });
    expect(verifyJwt(token, 'other', 1500)).toEqual({ ok: false, reason: 'BAD_SIGNATURE' });
    expect(verifyJwt('abc', 's', 1500)).toEqual({ ok: false, reason: 'MALFORMED' });
  });
});
