<script setup lang="ts">
import type { AndonAlert } from '@factory-pulse/contracts';
import { ref, watch } from 'vue';

const props = defineProps<{ alert: AndonAlert | null; loading: boolean }>();
const emit = defineEmits<{ confirm: [note: string]; close: [] }>();

const note = ref('');
// Chỉ xoá ghi chú khi mở cho alert mới (không xoá lúc dialog đang mờ dần khi đóng).
watch(
  () => props.alert?.id,
  (id) => {
    if (id) note.value = '';
  },
);
</script>

<template>
  <el-dialog
    :model-value="!!alert"
    title="Xử lý cảnh báo"
    width="460px"
    append-to-body
    :close-on-click-modal="!loading"
    @close="emit('close')"
  >
    <p
      v-if="alert"
      class="intro"
    >
      Đánh dấu <b class="mono">{{ alert.id }}</b> ({{ alert.message }}) là <b>đã xử lý</b>.
    </p>
    <el-input
      v-model="note"
      type="textarea"
      :rows="3"
      maxlength="500"
      show-word-limit
      placeholder="Ghi chú cách xử lý (không bắt buộc)"
      data-testid="resolve-note"
    />
    <template #footer>
      <el-button
        :disabled="loading"
        @click="emit('close')"
      >
        Huỷ
      </el-button>
      <el-button
        type="success"
        :loading="loading"
        data-testid="resolve-confirm"
        @click="emit('confirm', note)"
      >
        Xác nhận đã xử lý
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.intro {
  margin: 0 0 12px;
  line-height: 1.5;
}
</style>
