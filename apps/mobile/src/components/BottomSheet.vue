<template>
  <view
    v-if="open"
    class="mask"
    @tap.self="$emit('close')"
  >
    <view
      class="sheet"
      @tap.stop
    >
      <view class="title">
        {{ title }}
      </view>
      <slot />
    </view>
  </view>
</template>

<script setup lang="ts">
// Bottom sheet tối giản (không kéo thêm uni-ui): nội dung ở gần ngón cái, dễ thao tác một tay.
defineProps<{ open: boolean; title: string }>();
defineEmits<{ close: [] }>();
</script>

<style lang="scss" scoped>
.mask {
  position: fixed;
  inset: 0;
  background: rgba(15, 27, 45, 0.5);
  z-index: 999;
  display: flex;
  align-items: flex-end;
}
.sheet {
  width: 100%;
  background: #fff;
  border-radius: 28rpx 28rpx 0 0;
  padding: 32rpx 28rpx calc(32rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
}
.title {
  font-size: 34rpx;
  font-weight: 700;
  margin-bottom: 24rpx;
}
</style>
