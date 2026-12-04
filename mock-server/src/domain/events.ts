import type { ServerEventMap, ServerEventType, WsChannel } from '@factory-pulse/contracts';

export interface DomainEvent<K extends ServerEventType = ServerEventType> {
  type: K;
  payload: ServerEventMap[K];
  /** Những kênh WS sẽ nhận event này. */
  channels: WsChannel[];
}

type Listener = (event: DomainEvent) => void;

/** Bus nội bộ: domain phát event, WS hub lắng nghe. Domain không biết gì về WebSocket. */
export class EventBus {
  private listeners = new Set<Listener>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  publish<K extends ServerEventType>(type: K, payload: ServerEventMap[K], channels: WsChannel[]): void {
    const event = { type, payload, channels } as DomainEvent;
    for (const listener of this.listeners) listener(event);
  }
}
