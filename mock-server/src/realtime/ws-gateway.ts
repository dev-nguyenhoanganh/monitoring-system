import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { WS_PATH } from '@factory-pulse/contracts';
import type { Hub } from './hub';

/** Transport `ws` cho Hub: nhận upgrade từ http server, bọc socket thành `HubSocket`. */
export class WsGateway {
  private readonly wss = new WebSocketServer({ noServer: true });

  constructor(private readonly hub: Hub) {}

  /** Gắn vào sự kiện 'upgrade' của http server. */
  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== WS_PATH) {
      socket.destroy();
      return;
    }
    this.wss.handleUpgrade(req, socket, head, (ws) => this.attach(ws, url.searchParams.get('token')));
  }

  close(): void {
    this.wss.close();
  }

  private attach(ws: WebSocket, token: string | null): void {
    const connection = this.hub.connect(
      {
        isOpen: () => ws.readyState === WebSocket.OPEN,
        send: (data) => ws.send(data),
        close: (code, reason) => ws.close(code, reason),
        terminate: () => ws.terminate(),
        ping: () => ws.ping(),
      },
      token,
    );
    if (!connection) return;
    ws.on('pong', () => connection.pong());
    ws.on('message', (data) => connection.receive(data.toString()));
    ws.on('close', () => connection.closed());
    ws.on('error', (err) => console.warn('[ws] error', err.message));
  }
}
