import type { ServerEventType, WsChannel } from '@factory-pulse/contracts';
import { onScopeDispose, toValue, watch, type MaybeRefOrGetter } from 'vue';
import { realtime, realtimeState } from './connection';
import type { EventMessageOf, ServerEventMessage } from '@factory-pulse/realtime';

/**
 * Subscribe một kênh trong vòng đời component/effect scope; tự UNSUBSCRIBE khi unmount.
 * `channel` có thể là ref/getter: đổi kênh (ví dụ đổi :id trên route) sẽ huỷ kênh cũ, subscribe kênh mới.
 * `null` = tạm không subscribe.
 */
export function useRealtime(channel: MaybeRefOrGetter<WsChannel | null>, handler: (msg: ServerEventMessage) => void): void {
  let off: (() => void) | null = null;
  watch(
    () => toValue(channel),
    (ch) => {
      off?.();
      off = ch ? realtime.subscribe(ch, handler) : null;
    },
    { immediate: true },
  );
  onScopeDispose(() => {
    off?.();
    off = null;
  });
}

/** Nghe một loại event (đã dedupe + lọc sequence). Cần có nơi subscribe kênh tương ứng. */
export function useRealtimeEvent<K extends ServerEventType>(type: K, handler: (msg: EventMessageOf<K>) => void): void {
  onScopeDispose(realtime.on(type, handler));
}

/** Gọi `handler` sau mỗi lần (re)connect: nơi refetch snapshot REST. */
export function useResync(handler: () => void): void {
  onScopeDispose(realtime.onResync(handler));
}

export function useRealtimeState() {
  return realtimeState;
}
