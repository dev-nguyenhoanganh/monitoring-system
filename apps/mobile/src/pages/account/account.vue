<template>
  <view class="page">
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
    <button
      class="btn danger"
      data-testid="logout"
      @tap="session.logout()"
    >
      Đăng xuất
    </button>
  </view>
</template>

<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app';
import { API_BASE_URL, IS_DEMO } from '@/config';
import { getDeviceId } from '@/services/device';
import { requireSession, useSessionStore } from '@/stores/session';

const session = useSessionStore();
const deviceId = getDeviceId();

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
</style>
