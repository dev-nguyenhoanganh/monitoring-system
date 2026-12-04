<template>
  <div class="nf">
    <el-result
      icon="info"
      title="404"
      sub-title="Không tìm thấy trang bạn yêu cầu."
    >
      <template #extra>
        <el-button
          type="primary"
          @click="$router.push('/')"
        >
          Về trang chính
        </el-button>
      </template>
    </el-result>
  </div>
</template>

<style scoped>
.nf {
  min-height: 100%;
  display: grid;
  place-items: center;
}
</style>
