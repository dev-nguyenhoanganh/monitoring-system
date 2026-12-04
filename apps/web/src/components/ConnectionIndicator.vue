<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { realtime, useRealtimeState } from '@/realtime';
import { formatTime } from '@/utils/format';

/** Chấm trạng thái WebSocket trên header: xanh = trực tuyến, vàng = đang kết nối, đỏ = mất kết nối. */
const state = useRealtimeState();

// Đồng hồ cho "thử lại sau Xs": chỉ chạy khi đang chờ reconnect.
const now = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | undefined;
watch(
  () => state.status,
  (status) => {
    clearInterval(ticker);
    ticker = undefined;
    now.value = Date.now();
    if (status === 'reconnecting') ticker = setInterval(() => (now.value = Date.now()), 500);
  },
  { immediate: true },
);
onBeforeUnmount(() => clearInterval(ticker));

const view = computed(() => {
  switch (state.status) {
    case 'open':
      return { tone: 'ok', label: 'Realtime: trực tuyến' };
    case 'connecting':
      return { tone: 'wait', label: 'Realtime: đang kết nối…' };
    case 'reconnecting': {
      if (!state.nextRetryAt) return { tone: 'down', label: 'Realtime: mất kết nối, đang kết nối lại…' };
      const secs = Math.max(0, Math.ceil((state.nextRetryAt - now.value) / 1000));
      return { tone: 'down', label: secs > 0 ? `Realtime: mất kết nối, thử lại sau ${secs}s` : 'Realtime: đang kết nối lại…' };
    }
    default:
      return { tone: 'off', label: 'Realtime: đã ngắt' };
  }
});

const detail = computed(() => {
  const parts = [`Lần thử: ${state.attempt}`];
  if (state.lastMessageAt) parts.push(`Message cuối: ${formatTime(new Date(state.lastMessageAt).toISOString())}`);
  if (state.lastCloseCode !== null) parts.push(`Mã close gần nhất: ${state.lastCloseCode}`);
  return parts.join(' · ');
});
</script>

<template>
  <div class="conn-wrap">
    <el-tooltip
      :content="detail"
      placement="bottom"
      :show-after="200"
    >
      <button
        type="button"
        class="conn"
        :class="`is-${view.tone}`"
        aria-live="polite"
        @click="realtime.reconnectNow()"
      >
        <span class="dot" />
        <span class="label">{{ view.label }}</span>
      </button>
    </el-tooltip>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;

.conn-wrap {
  display: flex;
}

.conn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 10px;
  border: 1px solid #2c3e55;
  border-radius: 999px;
  background: transparent;
  color: $sidebar-text;
  font: inherit;
  font-size: 12px;
  cursor: default;
  white-space: nowrap;

  &.is-down {
    cursor: pointer;
    color: #fff;
    border-color: #6b2a25;
    background: rgb(217 45 32 / 16%);
  }
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: $sidebar-text;
}

.is-ok .dot {
  background: #34c172;
  box-shadow: 0 0 0 3px rgb(52 193 114 / 22%);
}

.is-wait .dot {
  background: $accent;
  animation: blink 1s ease-in-out infinite;
}

.is-down .dot {
  background: #f0483e;
  animation: blink 1s ease-in-out infinite;
}

@keyframes blink {
  50% {
    opacity: 0.35;
  }
}

.label {
  @media (max-width: 760px) {
    display: none;
  }
}
</style>
