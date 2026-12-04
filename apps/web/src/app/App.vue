<script setup lang="ts">
import vi from 'element-plus/es/locale/lang/vi';
import ShaderBackground from '@/background/ShaderBackground.vue';
</script>

<template>
  <!-- Một nền động cho cả app (login + layout chính) → chỉ 1 WebGL context, không tạo lại khi đổi trang. -->
  <ShaderBackground />
  <el-config-provider :locale="vi">
    <router-view />
  </el-config-provider>
</template>
