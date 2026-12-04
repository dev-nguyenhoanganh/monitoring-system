<script setup lang="ts">
import vi from 'element-plus/es/locale/lang/vi';
</script>

<template>
  <el-config-provider :locale="vi">
    <router-view />
  </el-config-provider>
</template>
