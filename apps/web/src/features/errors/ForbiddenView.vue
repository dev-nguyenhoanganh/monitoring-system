<script setup lang="ts">
import { computed } from 'vue';
import { useAuthStore } from '@/stores/auth';
import { homePathFor } from '@/router/access';

const auth = useAuthStore();
const home = computed(() => homePathFor(auth.roles));
</script>

<template>
  <div class="page">
    <div class="panel">
      <el-result
        icon="warning"
        title="403 – Không có quyền truy cập"
        sub-title="Tài khoản của bạn không được phép xem trang này."
      >
        <template #extra>
          <el-button
            type="primary"
            @click="$router.push(home)"
          >
            Về trang chính
          </el-button>
        </template>
      </el-result>
    </div>
  </div>
</template>
