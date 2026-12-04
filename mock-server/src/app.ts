import { createServer, type Server } from 'node:http';
import { API_BASE_PATH } from '@factory-pulse/contracts';
import { createMockCore, type CoreOptions, type MockCore } from './core';
import { handleNodeRequest } from './http/node-adapter';
import { WsGateway } from './realtime/ws-gateway';

export interface App extends Omit<MockCore, 'close'> {
  server: Server;
  close(): Promise<void>;
}

export type AppOptions = CoreOptions;

/** Mock server chạy trên Node: lõi (`core.ts`) + node:http + WebSocket (`ws`). */
export function createApp(options: AppOptions = {}): App {
  const core = createMockCore(options);
  const gateway = new WsGateway(core.hub);

  const server = createServer((req, res) => {
    const target = req.url?.startsWith(API_BASE_PATH) ? core.api : core.dev;
    void handleNodeRequest(target, req, res);
  });
  server.on('upgrade', (req, socket, head) => gateway.handleUpgrade(req, socket, head));

  return {
    ...core,
    server,
    close: () =>
      new Promise<void>((resolve) => {
        core.close();
        gateway.close();
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
