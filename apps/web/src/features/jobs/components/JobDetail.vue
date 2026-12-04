<script setup lang="ts">
import type { Job, JobAction } from '@factory-pulse/contracts';
import { CircleCheck, VideoPause, VideoPlay } from '@element-plus/icons-vue';
import type { Component } from 'vue';
import { formatDateTime, formatNumber } from '@/utils/format';
import { canApplyJobAction, JOB_ACTION_LABELS, JOB_STATUS_META, jobProgress } from '../job-actions';
import JobStatusTag from './JobStatusTag.vue';

/**
 * Nội dung ngăn chi tiết Job: số lượng, thông tin, và nút thao tác cho Operator.
 * Không gọi API: phát `action` để trang cha xử lý (hỏi lý do pause, xác nhận stop, gửi request).
 */
defineProps<{
  job: Job;
  /** Chỉ Operator thấy nút thao tác; role khác thấy thông báo chỉ xem. */
  isOperator: boolean;
  /** Thao tác đang gửi của Job này; có giá trị thì khoá mọi nút. */
  busyAction?: JobAction;
  /** Nhãn lý do pause đã tra sẵn. */
  pauseReasonLabel: string;
  currentUserId?: string;
  currentUserName?: string;
}>();
const emit = defineEmits<{ action: [action: JobAction] }>();

const ACTION_UI: Record<JobAction, { type: 'success' | 'warning' | 'primary' | 'danger'; icon: Component }> = {
  START: { type: 'success', icon: VideoPlay },
  PAUSE: { type: 'warning', icon: VideoPause },
  RESUME: { type: 'primary', icon: VideoPlay },
  STOP: { type: 'danger', icon: CircleCheck },
};
const ACTION_ORDER: JobAction[] = ['START', 'PAUSE', 'RESUME', 'STOP'];
</script>

<template>
  <div class="job-detail">
    <div class="job-head">
      <JobStatusTag
        :status="job.status"
        size="large"
      />
      <span class="muted">Cập nhật {{ formatDateTime(job.updatedAt) }}</span>
    </div>

    <div class="qty">
      <div class="qty-numbers">
        <span class="qty-actual num">{{ formatNumber(job.actualQuantity) }}</span>
        <span class="muted num">/ {{ formatNumber(job.plannedQuantity) }} sản phẩm</span>
        <span class="qty-pct num">{{ jobProgress(job) }}%</span>
      </div>
      <el-progress
        :percentage="jobProgress(job)"
        :show-text="false"
        :stroke-width="12"
        :color="JOB_STATUS_META[job.status].color"
      />
    </div>

    <dl class="facts">
      <dt>Máy</dt>
      <dd>
        <router-link
          :to="{ name: 'machine-detail', params: { id: job.machineId } }"
          class="mono link"
        >
          {{ job.machineId }}
        </router-link>
      </dd>
      <dt>Sản phẩm</dt>
      <dd class="mono">
        {{ job.productCode }}
      </dd>
      <dt>Bắt đầu</dt>
      <dd class="num">
        {{ formatDateTime(job.startTime) }}
      </dd>
      <dt>Kết thúc</dt>
      <dd class="num">
        {{ formatDateTime(job.endTime) }}
      </dd>
      <dt>Lý do dừng</dt>
      <dd :class="{ 'pause-reason': job.status === 'PAUSED' }">
        {{ job.status === 'PAUSED' ? pauseReasonLabel : '—' }}
      </dd>
      <dt>Operator</dt>
      <dd>{{ job.operatorId === currentUserId ? `${currentUserName} (bạn)` : (job.operatorId ?? 'Chưa nhận') }}</dd>
    </dl>

    <div
      v-if="isOperator"
      class="actions"
      data-testid="job-actions"
    >
      <el-button
        v-for="a in ACTION_ORDER"
        :key="a"
        :type="ACTION_UI[a].type"
        :icon="ACTION_UI[a].icon"
        size="large"
        :disabled="!canApplyJobAction(job.status, a) || !!busyAction"
        :loading="busyAction === a"
        :data-action="a"
        @click="emit('action', a)"
      >
        {{ JOB_ACTION_LABELS[a] }}
      </el-button>
      <p
        v-if="job.status === 'COMPLETED'"
        class="muted done-hint"
      >
        Job đã hoàn thành, không còn thao tác nào.
      </p>
    </div>
    <el-alert
      v-else
      type="info"
      :closable="false"
      show-icon
      title="Chế độ chỉ xem"
      description="Start / Pause / Resume / Stop do Operator thực hiện tại máy."
      class="readonly"
    />
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;

.link {
  color: var(--el-color-primary);
  text-decoration: none;
  font-weight: 600;

  &:hover {
    text-decoration: underline;
  }
}

.job-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
}

.qty {
  margin: 18px 0;
  padding: 14px;
  border: 1px solid $border;
  border-radius: $radius;
  background: #f9fafb;
}

.qty-numbers {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-bottom: 10px;
}

.qty-actual {
  font-size: 26px;
  font-weight: 700;
}

.qty-pct {
  margin-left: auto;
  font-size: 16px;
  font-weight: 650;
}

.facts {
  display: grid;
  grid-template-columns: 96px 1fr;
  gap: 10px 12px;
  margin: 0;

  dt {
    color: $text-muted;
  }

  dd {
    margin: 0;
  }
}

.pause-reason {
  font-weight: 650;
  color: #c76b00;
}

.actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-top: 24px;

  .el-button {
    margin: 0;
    height: 52px;
    font-size: 16px;
  }
}

.done-hint {
  grid-column: 1 / -1;
  margin: 0;
  text-align: center;
}

.readonly {
  margin-top: 24px;
}
</style>
