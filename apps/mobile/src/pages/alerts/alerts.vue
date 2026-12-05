<template>
  <view class="page">
    <AlertBanner />
    <view
      class="conn"
      :class="andon.connection.status"
      data-testid="realtime-status"
      :data-status="andon.connection.status"
    >
      {{ CONNECTION_LABEL[andon.connection.status] }}
    </view>
    <text
      v-if="andon.error"
      class="error-text"
    >
      {{ andon.error }}
    </text>
    <view
      v-if="andon.alerts.length === 0"
      class="empty"
    >
      Không có cảnh báo nào trên máy bạn phụ trách
    </view>
    <view
      v-for="a in andon.alerts"
      :key="a.id"
      class="card alert"
      :class="[SEVERITY_META[a.severity].tone, { fresh: seenOnOpen.includes(a.id) }]"
      :data-testid="`alert-${a.id}`"
      :data-severity="a.severity"
      @tap="openMachine(a.machineId)"
    >
      <view class="row">
        <text class="sev">
          {{ SEVERITY_META[a.severity].symbol }} {{ SEVERITY_META[a.severity].label }}
        </text>
        <text class="status">
          {{ ALERT_STATUS_LABEL[a.status] }}
        </text>
      </view>
      <text class="msg">
        {{ a.message }}
      </text>
      <text class="muted small">
        Máy {{ a.machineId }} · {{ formatDateTime(a.createdAt) }}<text v-if="seenOnOpen.includes(a.id)">
          · MỚI
        </text>
      </text>
    </view>
    <text class="muted note">
      Trưởng ca tiếp nhận và xử lý cảnh báo trên web dashboard.
    </text>
  </view>
</template>

<script setup lang="ts">
import type { RealtimeStatus } from '@factory-pulse/realtime';
import { onHide, onPullDownRefresh, onShow, onUnload } from '@dcloudio/uni-app';
import { ref } from 'vue';
import AlertBanner from '@/components/AlertBanner.vue';
import { ALERT_STATUS_LABEL, SEVERITY_META } from '@/features/andon/alerts';
import { useAndonStore } from '@/stores/andon';
import { requireSession } from '@/stores/session';
import { formatDateTime } from '@/utils/format';

const CONNECTION_LABEL: Record<RealtimeStatus, string> = {
  open: '● Đang nhận cảnh báo trực tiếp',
  connecting: '○ Đang kết nối…',
  reconnecting: '○ Mất kết nối, đang thử lại…',
  closed: '○ Chưa kết nối',
};

const andon = useAndonStore();
/** Cảnh báo chưa xem lúc mở trang: đánh dấu "MỚI" cho lần xem này rồi xoá badge. */
const seenOnOpen = ref<string[]>([]);

onShow(() => {
  if (!requireSession()) return;
  seenOnOpen.value = [...andon.unseen];
  andon.setViewing(true);
  void andon.refresh();
});

onHide(() => andon.setViewing(false));
onUnload(() => andon.setViewing(false));

onPullDownRefresh(async () => {
  await andon.refresh();
  uni.stopPullDownRefresh();
});

function openMachine(id: string): void {
  uni.navigateTo({ url: `/pages/machine/machine?id=${encodeURIComponent(id)}` });
}
</script>

<style lang="scss" scoped>
.conn {
  font-size: 26rpx;
  font-weight: 600;
  margin: 0 4rpx 20rpx;
  color: $fp-muted;
  &.open {
    color: $fp-success;
  }
  &.reconnecting {
    color: $fp-warning;
  }
}
.alert {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  border-left: 12rpx solid $fp-border;
  &.critical {
    border-left: 16rpx double $fp-danger;
    .sev {
      color: $fp-danger;
      font-size: 32rpx;
      letter-spacing: 1rpx;
    }
  }
  &.warning {
    border-left-color: $fp-warning;
    .sev {
      color: $fp-warning;
    }
  }
  &.info .sev {
    color: $fp-blue;
  }
  &.fresh {
    box-shadow: 0 0 0 4rpx rgba(11, 99, 206, 0.35);
  }
}
.row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.sev {
  font-weight: 800;
}
.status {
  font-size: 24rpx;
  color: $fp-muted;
}
.msg {
  font-weight: 600;
}
.small {
  font-size: 24rpx;
}
.note {
  display: block;
  text-align: center;
  font-size: 24rpx;
  margin-top: 16rpx;
}
</style>
