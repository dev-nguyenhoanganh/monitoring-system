<template>
  <view class="page">
    <AlertBanner />
    <view class="card summary">
      <view
        class="net"
        :class="sync.online ? 'on' : 'off'"
        data-testid="sync-network"
      >
        {{ sync.online ? '● Có mạng' : '○ Mất mạng' }}
      </view>
      <text class="muted">
        Đồng bộ lần cuối: {{ sync.lastSyncedAt ? formatDateTime(sync.lastSyncedAt) : 'chưa có' }}
      </text>
      <view class="counts">
        <view
          v-for="c in counters"
          :key="c.key"
          class="count"
          :class="c.key"
          :data-testid="`count-${c.key}`"
        >
          <text class="n">
            {{ c.value }}
          </text>
          <text class="l">
            {{ c.label }}
          </text>
        </view>
      </view>
      <view class="buttons">
        <button
          class="btn primary"
          data-testid="sync-now"
          :disabled="busy || !sync.online"
          @tap="run(() => sync.syncNow())"
        >
          Đồng bộ ngay
        </button>
        <button
          v-if="sync.failed > 0"
          class="btn ghost"
          data-testid="sync-retry"
          :disabled="busy || !sync.online"
          @tap="run(() => sync.retryFailed())"
        >
          Thử lại lỗi
        </button>
      </view>
    </view>

    <view class="section-title">
      Thao tác trên máy này
    </view>
    <view
      v-if="ordered.length === 0"
      class="empty"
    >
      Chưa có thao tác nào
    </view>
    <view
      v-for="item in ordered"
      :key="item.eventId"
      class="card item"
      :data-testid="`event-${item.jobId}-${item.sequence}`"
      :data-status="item.syncStatus"
    >
      <view class="row">
        <text class="what">
          {{ ACTION_LABEL[item.eventType] }} · {{ item.jobId }}
        </text>
        <text
          class="status"
          :class="item.syncStatus.toLowerCase()"
        >
          {{ STATUS_LABEL[item.syncStatus] }}
        </text>
      </view>
      <text class="muted small">
        #{{ item.sequence }} · {{ formatDateTime(item.timestamp) }}<text v-if="item.reasonCode">
          · {{ item.reasonCode }}
        </text>
      </text>
      <text
        v-if="item.lastError"
        class="reason"
        :class="item.syncStatus === 'CONFLICT' ? 'conflict' : ''"
      >
        {{ item.lastError }}<text v-if="item.serverJobStatus">
          (server: {{ item.serverJobStatus }})
        </text>
      </text>
      <text
        v-if="item.syncStatus === 'FAILED' && item.retryable && item.nextRetryAt"
        class="muted small"
      >
        Tự thử lại lúc {{ formatDateTime(new Date(item.nextRetryAt).toISOString()) }} (lần {{ item.attempts }})
      </text>
      <text
        v-if="item.syncStatus === 'FAILED' && !item.retryable"
        class="blocked small"
        data-testid="blocked-hint"
      >
        Không tự thử lại. Các thao tác sau của {{ item.jobId }} đang chờ event này: báo trưởng ca kiểm tra rồi bấm "Thử lại lỗi".
      </text>
    </view>
  </view>
</template>

<script setup lang="ts">
import type { SyncStatus } from '@factory-pulse/contracts';
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app';
import { computed, ref } from 'vue';
import AlertBanner from '@/components/AlertBanner.vue';
import { ACTION_LABEL } from '@/features/jobs/job-actions';
import { describeError } from '@/services/errors';
import { requireSession } from '@/stores/session';
import { useSyncStore } from '@/stores/sync';
import { formatDateTime } from '@/utils/format';

// Chữ + ký hiệu, không chỉ màu.
const STATUS_LABEL: Record<SyncStatus, string> = {
  PENDING: '⏳ Chờ gửi',
  SYNCING: '⟳ Đang gửi',
  SYNCED: '✓ Đã đồng bộ',
  FAILED: '✕ Lỗi',
  CONFLICT: '⚠ Xung đột',
};

const sync = useSyncStore();
const busy = ref(false);

const counters = computed(() => [
  { key: 'pending', label: 'Chờ gửi', value: sync.pending + sync.syncing },
  { key: 'failed', label: 'Lỗi', value: sync.failed },
  { key: 'conflict', label: 'Xung đột', value: sync.conflicts },
  { key: 'synced', label: 'Đã đồng bộ', value: sync.items.length - sync.unsynced - sync.conflicts },
]);

// Cần chú ý lên đầu (xung đột, lỗi, chờ), rồi mới tới đã đồng bộ; trong nhóm thì mới nhất trước.
const RANK: Record<SyncStatus, number> = { CONFLICT: 0, FAILED: 1, SYNCING: 2, PENDING: 3, SYNCED: 4 };
const ordered = computed(() =>
  [...sync.items].sort((a, b) => RANK[a.syncStatus] - RANK[b.syncStatus] || b.timestamp.localeCompare(a.timestamp)),
);

onShow(() => {
  if (requireSession()) void sync.refresh();
});

onPullDownRefresh(async () => {
  await sync.refresh();
  uni.stopPullDownRefresh();
});

async function run(fn: () => Promise<unknown>): Promise<void> {
  busy.value = true;
  try {
    await fn();
  } catch (e) {
    uni.showToast({ title: describeError(e), icon: 'none' });
  } finally {
    busy.value = false;
  }
}
</script>

<style lang="scss" scoped>
.summary {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}
.net {
  font-weight: 700;
  font-size: 32rpx;
  &.on {
    color: $fp-success;
  }
  &.off {
    color: $fp-warning;
  }
}
.counts {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12rpx;
}
.count {
  display: flex;
  flex-direction: column;
  align-items: center;
  background: $fp-bg;
  border-radius: 12rpx;
  padding: 12rpx 4rpx;
  .n {
    font-size: 40rpx;
    font-weight: 800;
  }
  .l {
    font-size: 22rpx;
    color: $fp-muted;
  }
  &.failed .n,
  &.conflict .n {
    color: $fp-danger;
  }
  &.synced .n {
    color: $fp-success;
  }
}
.buttons {
  display: flex;
  gap: 16rpx;
  .btn {
    flex: 1;
  }
}
.item {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  padding: 22rpx 28rpx;
}
.row {
  display: flex;
  justify-content: space-between;
  gap: 12rpx;
}
.what {
  font-weight: 700;
}
.small {
  font-size: 24rpx;
}
.status {
  font-weight: 700;
  font-size: 26rpx;
  white-space: nowrap;
  &.synced {
    color: $fp-success;
  }
  &.pending,
  &.syncing {
    color: $fp-blue;
  }
  &.failed,
  &.conflict {
    color: $fp-danger;
  }
}
.blocked {
  color: $fp-warning;
  font-weight: 600;
}
.reason {
  font-size: 26rpx;
  color: $fp-danger;
  &.conflict {
    font-weight: 600;
  }
}
</style>
