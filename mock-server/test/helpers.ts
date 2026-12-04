import type { AddressInfo } from 'node:net';
import type { LoginResponse } from '@factory-pulse/contracts';
import { createApp, type App } from '../src/app';

export interface TestServer {
  app: App;
  base: string;
  wsBase: string;
  login(username: string, deviceId?: string): Promise<LoginResponse>;
  call<T = unknown>(method: string, path: string, opts?: { token?: string; body?: unknown }): Promise<{ status: number; body: T }>;
}

export async function startTestServer(): Promise<TestServer> {
  const app = createApp({ seed: 42, machineCount: 50, simulate: false });
  await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  const call: TestServer['call'] = async (method, path, opts = {}) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
    });
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : undefined) as never };
  };

  return {
    app,
    base,
    wsBase: `ws://127.0.0.1:${port}`,
    call,
    async login(username, deviceId) {
      const res = await call<LoginResponse>('POST', '/api/v1/auth/login', {
        body: { username, password: 'password', ...(deviceId ? { deviceId } : {}) },
      });
      if (res.status !== 200) throw new Error(`login ${username} failed: ${res.status}`);
      return res.body;
    },
  };
}
