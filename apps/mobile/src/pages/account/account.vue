<template>
  <view class="page">
    <AlertBanner />
    <view class="card">
      <text
        class="name"
        data-testid="account-name"
      >
        {{ session.user?.displayName }}
      </text>
      <text class="muted">
        @{{ session.user?.username }} · {{ session.user?.roles.join(', ') }}
      </text>
    </view>
    <view class="card info">
      <view class="kv">
        <text class="muted">
          Máy được giao
        </text><text>{{ session.user?.assignedMachineIds?.length ?? 0 }}</text>
      </view>
      <view class="kv">
        <text class="muted">
          Thiết bị
        </text><text class="mono">
          {{ deviceId }}
        </text>
      </view>
      <view class="kv">
        <text class="muted">
          Server
        </text><text class="mono">
          {{ IS_DEMO ? 'Demo (mock trong app)' : API_BASE_URL }}
        </text>
      </view>
    </view>
    <view class="card info">
      <view
        class="kv link"
        data-testid="open-sync"
        @tap="openSync"
      >
        <text class="muted">
          Đồng bộ
        </text>
        <text>{{ sync.unsynced > 0 ? `${sync.unsynced} chờ gửi` : 'Đã đồng bộ' }} ›</text>
      </view>
      <view
        v-if="IS_DEMO"
        class="kv"
      >
        <view class="col">
          <text>Giả lập mất mạng</text>
          <text class="muted small">
            Chỉ có ở bản demo, để thử làm việc offline
          </text>
        </view>
        <view data-testid="toggle-offline">
          <switch
            :checked="offline"
            color="#a85b00"
            @change="toggleOffline"
          />
        </view>
      </view>
    </view>
    <button
      class="btn danger"
      data-testid="logout"
      @tap="logout"
    >
      Đăng xuất
    </button>
  </view>
</template>

<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app';
import { ref } from 'vue';
import AlertBanner from '@/components/AlertBanner.vue';
import { API_BASE_URL, IS_DEMO } from '@/config';
import { isSimulatedOffline, setSimulatedOffline } from '@/demo/network';
import { getDeviceId } from '@/services/device';
import { requireSession, useSessionStore } from '@/stores/session';
import { useSyncStore } from '@/stores/sync';

const session = useSessionStore();
const sync = useSyncStore();
const deviceId = getDeviceId();
const offline = ref(isSimulatedOffline());

function toggleOffline(e: Event): void {
  // Sự kiện change của <switch> trong UniApp mang giá trị ở `detail.value`.
  const value = (e as unknown as { detail: { value: boolean } }).detail.value;
  offline.value = value;
  setSimulatedOffline(value);
}

function openSync(): void {
  uni.navigateTo({ url: '/pages/sync/sync' });
}

/** Còn thao tác chưa gửi thì cảnh báo: event mang operatorId của người này, người khác đăng nhập sẽ không gửi thay được. */
function logout(): void {
  if (sync.unsynced === 0) {
    void session.logout();
    return;
  }
  uni.showModal({
    title: 'Còn thao tác chưa đồng bộ',
    content: `Còn ${sync.unsynced} thao tác chưa gửi lên server. Chúng vẫn được giữ trên máy và sẽ gửi khi bạn đăng nhập lại. Vẫn đăng xuất?`,
    confirmText: 'Đăng xuất',
    success: (r) => {
      if (r.confirm) void session.logout();
    },
  });
}

onShow(() => {
  requireSession();
});
</script>

<style lang="scss" scoped>
.name {
  display: block;
  font-size: 40rpx;
  font-weight: 700;
}
.info .kv {
  display: flex;
  justify-content: space-between;
  gap: 24rpx;
  min-height: 72rpx;
  align-items: center;
}
.mono {
  font-family: ui-monospace, Menlo, monospace;
  font-size: 24rpx;
  text-align: right;
  word-break: break-all;
}
.btn {
  margin-top: 24rpx;
}
.col {
  display: flex;
  flex-direction: column;
}
.small {
  font-size: 24rpx;
}
.link {
  min-height: 88rpx;
}
</style>
