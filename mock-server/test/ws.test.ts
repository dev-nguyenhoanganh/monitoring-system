import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { ServerMessage } from '@factory-pulse/contracts';
import { startTestServer, type TestServer } from './helpers';

let t: TestServer;
beforeAll(async () => (t = await startTestServer()));
afterAll(async () => t.app.close());

function connect(token: string) {
  const ws = new WebSocket(`${t.wsBase}/ws?token=${token}`);
  const inbox: ServerMessage[] = [];
  ws.on('message', (d) => inbox.push(JSON.parse(d.toString()) as ServerMessage));
  const waitFor = async (type: ServerMessage['type'], timeoutMs = 2000) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const found = inbox.find((m) => m.type === type);
      if (found) return found;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error(`Không nhận được ${type}`);
  };
  return { ws, inbox, waitFor };
}

describe('WebSocket hub', () => {
  it('token sai → đóng với mã 4401', async () => {
    const ws = new WebSocket(`${t.wsBase}/ws?token=bad`);
    const code = await new Promise<number>((resolve) => ws.on('close', (c) => resolve(c)));
    expect(code).toBe(4401);
  });

  it('subscribe factory rồi nhận telemetry khi simulator tick', async () => {
    const { accessToken } = await t.login('supervisor');
    const c = connect(accessToken);
    await c.waitFor('WELCOME');
    c.ws.send(JSON.stringify({ type: 'SUBSCRIBE', id: '1', ts: new Date().toISOString(), payload: { channels: ['factory:FAC-001'] } }));
    await c.waitFor('SUBSCRIBED');
    t.app.simulator.tick();
    const msg = await c.waitFor('MACHINE_TELEMETRY_UPDATED');
    expect(msg.type === 'MACHINE_TELEMETRY_UPDATED' && msg.payload.factoryId).toBe('FAC-001');
    c.ws.close();
  });

  it('không cho subscribe factory ngoài quyền', async () => {
    const { accessToken } = await t.login('operator');
    const c = connect(accessToken);
    await c.waitFor('WELCOME');
    c.ws.send(JSON.stringify({ type: 'SUBSCRIBE', id: '2', ts: new Date().toISOString(), payload: { channels: ['factory:FAC-999', 'machine:MCH-050'] } }));
    const err = await c.waitFor('ERROR');
    expect(err.type === 'ERROR' && err.payload.code).toBe('FORBIDDEN_CHANNEL');
    c.ws.close();
  });

  it('operator subscribe factory chỉ nhận telemetry của máy được giao', async () => {
    const { accessToken, user } = await t.login('operator');
    const c = connect(accessToken);
    await c.waitFor('WELCOME');
    c.ws.send(JSON.stringify({ type: 'SUBSCRIBE', id: '3', ts: new Date().toISOString(), payload: { channels: ['factory:FAC-001'] } }));
    await c.waitFor('SUBSCRIBED');
    t.app.simulator.tick();
    await c.waitFor('MACHINE_TELEMETRY_UPDATED');
    const machineIds = new Set(
      c.inbox.flatMap((m) => (m.type === 'MACHINE_TELEMETRY_UPDATED' ? [m.payload.machineId] : [])),
    );
    expect([...machineIds].every((id) => user.assignedMachineIds!.includes(id))).toBe(true);
    c.ws.close();
  });
});

