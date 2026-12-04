<script setup lang="ts">
defineProps<{ title: string; issue: number; description?: string }>();
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>{{ title }}</h1>
        <p v-if="description">
          {{ description }}
        </p>
      </div>
    </div>
    <div class="panel coming">
      <el-empty :description="`Tính năng này sẽ được làm ở issue #${issue}`" />
    </div>
  </div>
</template>

<style scoped lang="scss">
.coming {
  padding: 48px 16px;
}
</style>
