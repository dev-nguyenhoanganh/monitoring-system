<script setup lang="ts">
import { onLaunch, onShow } from '@dcloudio/uni-app';
import { IS_DEMO } from '@/config';
import { useSessionStore } from '@/stores/session';
import { useAndonStore } from '@/stores/andon';
import { useSyncStore } from '@/stores/sync';

onLaunch(() => {
  if (IS_DEMO) console.info('[FactoryPulse] Bản demo: mock-server chạy ngay trong app');
  // Mở lại app (kể cả sau khi bị kill): event SYNCING → PENDING rồi gửi lại (FR-08).
  if (useSessionStore().isLoggedIn) {
    useSyncStore().ensureStarted();
    void useAndonStore().start();
  }
});

// App quay lại foreground: thử gửi luôn, không chờ lượt retry.
onShow(() => {
  if (useSessionStore().isLoggedIn) void useSyncStore().syncNow();
});
</script>

<style lang="scss">
/* #ifdef H5 */
// Thanh tiêu đề và tabBar của H5 nằm ngoài `page` → không thừa hưởng font, đặt riêng.
body,
uni-page-head,
uni-tabbar {
  font-family: -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif;
}
/* #endif */

page {
  background: $fp-bg;
  color: $fp-text;
  font-family: -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif;
  font-size: 30rpx;
  line-height: 1.45;
}

.page {
  padding: 24rpx 24rpx 48rpx;
}

.card {
  background: $fp-card;
  border-radius: 20rpx;
  padding: 28rpx;
  margin-bottom: 20rpx;
  box-shadow: 0 2rpx 8rpx rgba(15, 27, 45, 0.06);
}

.muted {
  color: $fp-muted;
}

.section-title {
  font-size: 26rpx;
  font-weight: 600;
  color: $fp-muted;
  text-transform: uppercase;
  letter-spacing: 1rpx;
  margin: 24rpx 4rpx 12rpx;
}

.btn {
  min-height: $fp-touch;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16rpx;
  font-size: 34rpx;
  font-weight: 600;
  border: none;
  margin: 0;
  // <button> của UniApp có line-height cố định bằng chiều cao → chữ xuống dòng bị giãn.
  line-height: 1.3;
  padding: 16rpx 24rpx;
  &::after {
    border: none;
  }
  &.primary {
    background: $fp-blue;
    color: #fff;
  }
  &.success {
    background: $fp-success;
    color: #fff;
  }
  &.warning {
    background: $fp-warning;
    color: #fff;
  }
  &.danger {
    background: $fp-danger;
    color: #fff;
  }
  &.ghost {
    background: transparent;
    color: $fp-blue;
    border: 2rpx solid $fp-blue;
  }
  &[disabled] {
    opacity: 0.5;
  }
}

.input {
  min-height: 96rpx;
  border: 2rpx solid $fp-border;
  border-radius: 14rpx;
  padding: 0 24rpx;
  font-size: 32rpx;
  background: #fff;
  box-sizing: border-box;
}

.empty {
  text-align: center;
  color: $fp-muted;
  padding: 80rpx 0;
}

.error-text {
  color: $fp-danger;
}
</style>
