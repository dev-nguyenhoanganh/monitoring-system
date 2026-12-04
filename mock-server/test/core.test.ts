import { createHmac } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import type { ApiError, LoginResponse, Machine, Page, ServerMessage } from '@factory-pulse/contracts';
import { createMockCore } from '../src/core';
import type { HubSocket } from '../src/realtime/hub';
import * as browserCrypto from '../src/platform/crypto.browser';

// Lõi transport-free mà bản demo web dùng: router.dispatch() và Hub với socket giả.

describe('crypto.browser (bản demo) khớp node:crypto', () => {
  it('hmacSha256 cho cùng kết quả, kể cả biên padding, key dài và unicode', () => {
    const cases: Array<[string, string]> = [
      ['s', ''],
      ['factory-pulse-mock-secret', 'header.body'],
      ['k'.repeat(100), 'x'.repeat(55)],
      ['key', 'y'.repeat(56)],
      ['key', 'z'.repeat(64)],
      ['mật khẩu bí mật', 'Trưởng ca 🏭'.repeat(20)],
    ];
    for (const [secret, data] of cases) {
      expect(browserCrypto.hmacSha256(secret, data)).toBe(createHmac('sha256', secret).update(data).digest('base64url'));
    }
  });

  it('base64url, randomId, password', () => {
    const text = '{"name":"Máy dập 01"}';
    expect(browserCrypto.base64urlEncode(text)).toBe(Buffer.from(text).toString('base64url'));
    expect(browserCrypto.base64urlDecode(Buffer.from(text).toString('base64url'))).toBe(text);
    expect(browserCrypto.randomId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(browserCrypto.verifyPassword('password', browserCrypto.hashPassword('password'))).toBe(true);
    expect(browserCrypto.verifyPassword('wrong', browserCrypto.hashPassword('password'))).toBe(false);
  });
});

describe('core: router.dispatch + Hub không cần node:http/ws', () => {
  const core = createMockCore({ seed: 42, machineCount: 10, simulate: false });
  afterAll(() => core.close());

  const login = async (username: string) => {
    const res = await core.api.dispatch({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: {},
      body: JSON.stringify({ username, password: 'password' }),
    });
    expect(res.status).toBe(200);
    return res.body as LoginResponse;
  };

  it('trả { status, body } đúng contract', async () => {
    const { accessToken } = await login('supervisor');
    const ok = await core.api.dispatch({ method: 'GET', url: '/api/v1/machines?size=3', headers: { authorization: `Bearer ${accessToken}` } });
    expect(ok.status).toBe(200);
    expect((ok.body as Page<Machine>).items).toHaveLength(3);

    const noToken = await core.api.dispatch({ method: 'GET', url: '/api/v1/machines', headers: {} });
    expect(noToken.status).toBe(401);
    expect((noToken.body as ApiError).code).toBe('UNAUTHENTICATED');

    const badJson = await core.api.dispatch({ method: 'POST', url: '/api/v1/auth/login', headers: {}, body: '{' });
    expect(badJson.status).toBe(400);

    expect((await core.api.dispatch({ method: 'GET', url: '/api/v1/nope', headers: {} })).status).toBe(404);
  });

  function fakeSocket() {
    const sent: ServerMessage[] = [];
    const state = { open: true, closeCode: 0 };
    const socket: HubSocket = {
      isOpen: () => state.open,
      send: (data) => sent.push(JSON.parse(data) as ServerMessage),
      close: (code) => Object.assign(state, { open: false, closeCode: code }),
      terminate: () => (state.open = false),
      ping: () => undefined,
    };
    return { socket, sent, state };
  }

  it('Hub: token sai → đóng 4401; token đúng → WELCOME, SUBSCRIBE, nhận telemetry', async () => {
    const bad = fakeSocket();
    expect(core.hub.connect(bad.socket, 'bad')).toBeNull();
    expect(bad.state.closeCode).toBe(4401);

    const { accessToken } = await login('supervisor');
    const { socket, sent } = fakeSocket();
    const connection = core.hub.connect(socket, accessToken);
    expect(sent.map((m) => m.type)).toEqual(['WELCOME']);

    connection!.receive(JSON.stringify({ type: 'SUBSCRIBE', id: '1', ts: new Date().toISOString(), payload: { channels: ['factory:FAC-001'] } }));
    expect(sent.at(-1)?.type).toBe('SUBSCRIBED');

    core.simulator.tick();
    expect(sent.some((m) => m.type === 'MACHINE_TELEMETRY_UPDATED')).toBe(true);

    connection!.closed();
    expect(core.hub.clientCount()).toBe(0);
  });
});
