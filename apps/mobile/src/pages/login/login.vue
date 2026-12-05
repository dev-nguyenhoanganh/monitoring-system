<template>
  <view class="login">
    <view class="brand">
      <text class="logo">
        FactoryPulse
      </text>
      <text class="sub">
        App Operator
      </text>
    </view>

    <view class="card form">
      <text class="label">
        Tên đăng nhập
      </text>
      <input
        v-model="username"
        class="input"
        data-testid="login-username"
        placeholder="operator"
        :adjust-position="true"
      >
      <text class="label">
        Mật khẩu
      </text>
      <input
        v-model="password"
        class="input"
        data-testid="login-password"
        password
        placeholder="••••••••"
        confirm-type="go"
        @confirm="submit"
      >
      <text
        v-if="error"
        class="error-text"
        data-testid="login-error"
      >
        {{ error }}
      </text>
      <button
        class="btn primary"
        data-testid="login-submit"
        :loading="loading"
        :disabled="loading"
        @tap="submit"
      >
        Đăng nhập
      </button>

      <view
        v-if="IS_DEMO"
        class="demo"
      >
        <text class="muted">
          Bản demo: dữ liệu giả lập chạy ngay trong app.
        </text>
        <button
          class="btn ghost"
          data-testid="demo-operator"
          :disabled="loading"
          @tap="demo"
        >
          Vào nhanh: operator
        </button>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app';
import { ref } from 'vue';
import { IS_DEMO } from '@/config';
import { describeError } from '@/services/errors';
import { HOME_PAGE, useSessionStore } from '@/stores/session';
import { useAndonStore } from '@/stores/andon';
import { useSyncStore } from '@/stores/sync';

const session = useSessionStore();
const username = ref('');
const password = ref('');
const loading = ref(false);
const error = ref('');

onShow(() => {
  if (session.isLoggedIn) uni.switchTab({ url: HOME_PAGE });
});

async function submit(): Promise<void> {
  if (loading.value) return;
  if (!username.value.trim() || !password.value) {
    error.value = 'Nhập tên đăng nhập và mật khẩu';
    return;
  }
  loading.value = true;
  error.value = '';
  try {
    await session.login(username.value.trim(), password.value);
    useSyncStore().ensureStarted();
    void useAndonStore().start();
    uni.switchTab({ url: HOME_PAGE });
  } catch (e) {
    error.value = describeError(e);
  } finally {
    loading.value = false;
  }
}

function demo(): void {
  username.value = 'operator';
  password.value = 'password';
  void submit();
}
</script>

<style lang="scss" scoped>
.login {
  min-height: 100vh;
  padding: 160rpx 40rpx 40rpx;
  box-sizing: border-box;
  background: linear-gradient(180deg, $fp-navy 0 46%, $fp-bg 46%);
}
.brand {
  display: flex;
  flex-direction: column;
  color: #fff;
  margin-bottom: 48rpx;
}
.logo {
  font-size: 56rpx;
  font-weight: 800;
  letter-spacing: 1rpx;
}
.sub {
  opacity: 0.75;
  font-size: 30rpx;
}
.form {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 40rpx 32rpx;
}
.label {
  font-weight: 600;
  margin-top: 8rpx;
}
.btn {
  margin-top: 24rpx;
}
.demo {
  margin-top: 24rpx;
  padding-top: 24rpx;
  border-top: 2rpx dashed $fp-border;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  font-size: 26rpx;
}
</style>
