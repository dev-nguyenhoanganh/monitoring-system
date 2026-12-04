<script setup lang="ts">
import type { DowntimeReason, Job } from '@factory-pulse/contracts';

/** Chọn lý do Pause: mỗi lý do là một nút lớn, chạm 1 lần là gửi (thao tác nhanh tại trạm). */
defineProps<{ job: Job | null; reasons: readonly DowntimeReason[]; sending: string | null; error: string | null }>();
const emit = defineEmits<{ pick: [code: string]; close: []; retry: [] }>();
</script>

<template>
  <el-dialog
    :model-value="!!job"
    :title="job ? `Tạm dừng ${job.code}` : ''"
    width="520px"
    append-to-body
    :close-on-click-modal="!sending"
    data-testid="pause-dialog"
    @close="emit('close')"
  >
    <p class="hint">
      Chọn lý do dừng máy:
    </p>
    <el-alert
      v-if="error"
      type="error"
      :closable="false"
      show-icon
      :title="error"
    >
      <el-button
        link
        type="primary"
        @click="emit('retry')"
      >
        Tải lại danh sách lý do
      </el-button>
    </el-alert>
    <div
      v-else
      v-loading="reasons.length === 0"
      class="chips"
    >
      <button
        v-for="r in reasons"
        :key="r.code"
        type="button"
        class="chip"
        :class="{ 'is-sending': sending === r.code }"
        :disabled="!!sending"
        :data-reason="r.code"
        @click="emit('pick', r.code)"
      >
        <span class="chip-label">{{ r.label }}</span>
        <span class="chip-code mono">{{ r.code }}</span>
      </button>
    </div>
  </el-dialog>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;

.hint {
  margin: 0 0 12px;
  color: $text-muted;
}

.chips {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  min-height: 120px;

  @media (max-width: 520px) {
    grid-template-columns: 1fr;
  }
}

.chip {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-height: 64px;
  padding: 12px 14px;
  border: 1.5px solid $border;
  border-radius: 10px;
  background: $surface;
  color: $text;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.12s, background 0.12s;

  &:hover:not(:disabled) {
    border-color: #c76b00;
    background: #fff7ec;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  &.is-sending {
    opacity: 1;
    border-color: #c76b00;
    background: #fff1dc;
  }
}

.chip-label {
  font-size: 16px;
  font-weight: 650;
}

.chip-code {
  font-size: 11px;
  color: $text-muted;
}
</style>
