<template>
  <view
    class="sync-bar"
    :class="state.tone"
    data-testid="sync-bar"
    :data-state="state.key"
    @tap="open"
  >
    <text class="icon">
      {{ state.icon }}
    </text>
    <text class="text">
      {{ state.text }}
    </text>
    <text
      v-if="state.key !== 'ok'"
      class="more"
    >
      ›
    </text>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useSyncStore } from '@/stores/sync';

// Trạng thái đồng bộ luôn thấy được nhưng không gây nhiễu (ROADMAP bài UX 3):
// bình thường chỉ là một dòng nhỏ màu xám; chỉ nổi màu khi có việc Operator cần biết.
const props = defineProps<{ fromCache?: boolean }>();
const sync = useSyncStore();

const state = computed(() => {
  if (sync.failed + sync.conflicts > 0) {
    return { key: 'error', tone: 'danger', icon: '✕', text: `${sync.failed + sync.conflicts} thao tác lỗi đồng bộ, chạm để xem` };
  }
  if (!sync.online) {
    const waiting = sync.unsynced > 0 ? ` · ${sync.unsynced} thao tác chờ gửi` : '';
    return { key: 'offline', tone: 'warning', icon: '⚠', text: `Mất mạng, đang làm việc offline${waiting}` };
  }
  if (sync.unsynced > 0) return { key: 'syncing', tone: 'info', icon: '⟳', text: `Đang đồng bộ ${sync.unsynced} thao tác…` };
  if (props.fromCache) return { key: 'cache', tone: 'warning', icon: '⚠', text: 'Đang xem dữ liệu đã lưu trên máy' };
  return { key: 'ok', tone: 'ok', icon: '✓', text: 'Đã đồng bộ' };
});

function open(): void {
  uni.navigateTo({ url: '/pages/sync/sync' });
}
</script>

<style lang="scss" scoped>
.sync-bar {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 14rpx 20rpx;
  border-radius: 14rpx;
  margin-bottom: 20rpx;
  font-size: 26rpx;
  font-weight: 600;
}
.text {
  flex: 1;
}
.icon {
  width: 32rpx;
  text-align: center;
}
.ok {
  color: $fp-muted;
  padding: 4rpx 8rpx;
  font-weight: 500;
}
.info {
  background: rgba(11, 99, 206, 0.1);
  color: $fp-blue;
}
.warning {
  background: rgba(168, 91, 0, 0.12);
  color: $fp-warning;
}
.danger {
  background: rgba(192, 38, 45, 0.1);
  color: $fp-danger;
}
.more {
  font-size: 34rpx;
}
</style>
