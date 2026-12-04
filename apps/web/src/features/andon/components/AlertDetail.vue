<script setup lang="ts">
import type { AndonAlert } from '@factory-pulse/contracts';
import { Check, CircleCheck } from '@element-plus/icons-vue';
import type { AndonActionKind } from '@/stores/andon';
import { formatDateTime } from '@/utils/format';
import { ALERT_TYPE_LABELS, andonActionsFor } from '../andon';
import AlertStatusTag from './AlertStatusTag.vue';
import SeverityTag from './SeverityTag.vue';

/**
 * Nội dung ngăn chi tiết cảnh báo Andon. Không gọi API: phát `acknowledge` / `resolve` cho trang cha.
 */
const props = defineProps<{
  alert: AndonAlert;
  /** Thao tác đang gửi của alert này; có giá trị thì khoá cả hai nút. */
  pending?: AndonActionKind;
  currentUserId?: string;
  currentUserName?: string;
}>();
const emit = defineEmits<{ acknowledge: []; resolve: [] }>();

function userLabel(id: string | null): string {
  if (!id) return '—';
  return id === props.currentUserId ? `${props.currentUserName ?? id} (bạn)` : id;
}
</script>

<template>
  <div class="alert-detail">
    <div class="drawer-tags">
      <SeverityTag
        :severity="alert.severity"
        size="large"
      />
      <AlertStatusTag
        :status="alert.status"
        size="large"
      />
    </div>
    <p class="drawer-msg">
      {{ alert.message }}
    </p>
    <dl class="facts">
      <dt>Máy</dt>
      <dd>
        <router-link
          :to="{ name: 'machine-detail', params: { id: alert.machineId } }"
          class="mono link"
        >
          {{ alert.machineId }}
        </router-link>
      </dd>
      <dt>Loại</dt>
      <dd>{{ ALERT_TYPE_LABELS[alert.type] ?? alert.type }} <span class="muted mono">({{ alert.type }})</span></dd>
      <dt>Phát sinh</dt>
      <dd class="num">
        {{ formatDateTime(alert.createdAt) }}
      </dd>
      <dt>Xác nhận</dt>
      <dd>
        <template v-if="alert.acknowledgedAt">
          <span class="num">{{ formatDateTime(alert.acknowledgedAt) }}</span> · {{ userLabel(alert.acknowledgedBy) }}
        </template>
        <span
          v-else
          class="muted"
        >Chưa</span>
      </dd>
      <dt>Xử lý</dt>
      <dd>
        <template v-if="alert.resolvedAt">
          <span class="num">{{ formatDateTime(alert.resolvedAt) }}</span> · {{ userLabel(alert.resolvedBy) }}
        </template>
        <span
          v-else
          class="muted"
        >Chưa</span>
      </dd>
      <template v-if="alert.resolutionNote">
        <dt>Ghi chú</dt>
        <dd class="note">
          {{ alert.resolutionNote }}
        </dd>
      </template>
    </dl>
    <div class="drawer-actions">
      <el-button
        type="warning"
        size="large"
        :icon="Check"
        :disabled="!andonActionsFor(alert.status).acknowledge || !!pending"
        :loading="pending === 'acknowledge'"
        @click="emit('acknowledge')"
      >
        Xác nhận
      </el-button>
      <el-button
        type="success"
        size="large"
        :icon="CircleCheck"
        :disabled="!andonActionsFor(alert.status).resolve || !!pending"
        :loading="pending === 'resolve'"
        @click="emit('resolve')"
      >
        Xử lý
      </el-button>
    </div>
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

.drawer-tags {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.drawer-msg {
  margin: 14px 0 18px;
  font-size: 16px;
  font-weight: 600;
}

.facts {
  display: grid;
  grid-template-columns: 96px 1fr;
  gap: 10px 12px;
  margin: 0;
  padding-top: 14px;
  border-top: 1px solid $border;

  dt {
    color: $text-muted;
  }

  dd {
    margin: 0;
  }
}

.note {
  white-space: pre-wrap;
}

.drawer-actions {
  display: flex;
  gap: 10px;
  margin-top: 24px;

  .el-button {
    flex: 1;
  }
}
</style>
