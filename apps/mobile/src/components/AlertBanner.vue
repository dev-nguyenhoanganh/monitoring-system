<template>
  <view
    v-if="andon.banner"
    class="banner"
    :class="meta.tone"
    data-testid="alert-banner"
    @tap="open"
  >
    <text class="symbol">
      {{ meta.symbol }}
    </text>
    <view class="body">
      <text class="title">
        {{ meta.label }} · Máy {{ andon.banner.machineId }}
      </text>
      <text class="msg">
        {{ andon.banner.message }}
      </text>
    </view>
    <text
      class="close"
      @tap.stop="andon.dismissBanner()"
    >
      ✕
    </text>
  </view>
</template>

<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app';
import { computed } from 'vue';
import { SEVERITY_META } from '@/features/andon/alerts';
import { useAndonStore } from '@/stores/andon';

// Banner nổi trên đầu trang khi có cảnh báo mới (UniApp không có layout chung → mỗi trang chính đặt một bản).
const andon = useAndonStore();
const meta = computed(() => SEVERITY_META[andon.banner?.severity ?? 'INFO']);

// setTabBarBadge thất bại khi đang ở trang không có tabBar (Login) → mỗi lần trang hiện lại thì đặt lại badge.
onShow(() => andon.updateBadge());

function open(): void {
  andon.dismissBanner();
  uni.switchTab({ url: '/pages/alerts/alerts' });
}
</script>

<style lang="scss" scoped>
.banner {
  position: fixed;
  left: 16rpx;
  right: 16rpx;
  top: calc(16rpx + var(--window-top, 0px));
  z-index: 998;
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 20rpx 24rpx;
  border-radius: 18rpx;
  color: #fff;
  box-shadow: 0 8rpx 24rpx rgba(15, 27, 45, 0.3);
}
.critical {
  background: $fp-danger;
  // Sọc chéo: vẫn nhận ra là "nghiêm trọng" trên màn hình đen trắng / với người mù màu.
  background-image: repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.14) 0 16rpx, transparent 16rpx 32rpx);
  border: 6rpx solid #fff;
}
.warning {
  background: $fp-warning;
}
.info {
  background: $fp-navy;
}
.symbol {
  font-size: 48rpx;
  font-weight: 800;
  width: 56rpx;
  text-align: center;
}
.body {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.title {
  font-weight: 800;
  font-size: 30rpx;
}
.msg {
  font-size: 26rpx;
  opacity: 0.95;
}
.close {
  font-size: 34rpx;
  padding: 8rpx 12rpx;
}
</style>
