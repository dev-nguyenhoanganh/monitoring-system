<script setup lang="ts">
import type { AndonAlert } from '@factory-pulse/contracts';
import { Check, CircleCheck, Refresh } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { computed, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { usePolling } from '@/composables/usePolling';
import { useResync } from '@/realtime';
import { toAppError } from '@/services/errors';
import { useAndonStore } from '@/stores/andon';
import { useAuthStore } from '@/stores/auth';
import { formatDateTime, formatDuration } from '@/utils/format';
import {
  ALERT_TYPE_LABELS,
  ANDON_PAGE_SIZES,
  ANDON_SEVERITIES,
  ANDON_STATUS_META,
  ANDON_STATUSES,
  andonActionsFor,
  andonFiltersToQuery,
  parseAndonFilters,
  SEVERITY_META,
  type AndonFilters,
} from './andon';
import AlertStatusTag from './components/AlertStatusTag.vue';
import ResolveAlertDialog from './components/ResolveAlertDialog.vue';
import SeverityTag from './components/SeverityTag.vue';

/** Lưới an toàn khi lỡ event WS; cập nhật chính đến từ `useAndonBadge` (ANDON_ALERT_*). */
const SAFETY_POLL_MS = 60_000;

const route = useRoute();
const router = useRouter();
const store = useAndonStore();
const auth = useAuthStore();

// ---------- filter ↔ URL ----------
const filters = computed(() => parseAndonFilters(route.query));
watch(
  () => route.query,
  () => {
    if (route.name === 'andon') void store.setFilters(filters.value);
  },
  { immediate: true },
);

function update(patch: Partial<AndonFilters>) {
  const next = { ...filters.value, ...('page' in patch ? {} : { page: 1 }), ...patch };
  void router.replace({ query: andonFiltersToQuery(next) });
}
const hasFilters = computed(() => !!(filters.value.status || filters.value.severity));

// Event ANDON_ALERT_* được AppLayout (useAndonBadge) đưa vào store. Sau reconnect thì lấy lại snapshot.
useResync(() => void store.reload({ silent: true }));
usePolling(() => store.reload({ silent: true }), SAFETY_POLL_MS);

// ---------- hiển thị ----------
function userLabel(id: string | null): string {
  if (!id) return '—';
  return id === auth.user?.id ? `${auth.user.displayName} (bạn)` : id;
}
const ageOf = (a: AndonAlert) => formatDuration(Date.now() - new Date(a.createdAt).getTime());
const rowClass = ({ row }: { row: AndonAlert }) =>
  `clickable${row.status === 'OPEN' ? ` is-open sev-${row.severity.toLowerCase()}` : ''}`;

// ---------- thao tác ----------
async function acknowledge(a: AndonAlert) {
  try {
    const updated = await store.acknowledge(a.id);
    if (updated) ElMessage.success(`Đã xác nhận cảnh báo ${a.id}`);
  } catch (err) {
    ElMessage.error({ message: `Không xác nhận được ${a.id}: ${toAppError(err).message}`, duration: 5000 });
  }
}

const resolving = shallowRef<AndonAlert | null>(null);
async function confirmResolve(note: string) {
  const a = resolving.value;
  if (!a) return;
  try {
    const updated = await store.resolve(a.id, note);
    if (updated) ElMessage.success(`Đã xử lý cảnh báo ${a.id}`);
    resolving.value = null;
  } catch (err) {
    resolving.value = null;
    ElMessage.error({ message: `Không xử lý được ${a.id}: ${toAppError(err).message}`, duration: 5000 });
  }
}

const detail = computed(() => store.current);
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>Andon</h1>
        <p>
          <span class="num">{{ store.total }}</span> cảnh báo ·
          <b class="open-count num">{{ store.openCount }}</b> đang mở · cập nhật realtime
        </p>
      </div>
      <el-button
        :icon="Refresh"
        :loading="store.loading"
        @click="store.reload()"
      >
        Làm mới
      </el-button>
    </div>

    <div class="panel toolbar">
      <el-radio-group
        :model-value="filters.status"
        @update:model-value="(v) => update({ status: (v as AndonFilters['status']) ?? '' })"
      >
        <el-radio-button value="">
          Tất cả
        </el-radio-button>
        <el-radio-button
          v-for="s in ANDON_STATUSES"
          :key="s"
          :value="s"
        >
          {{ ANDON_STATUS_META[s].label }}
        </el-radio-button>
      </el-radio-group>
      <el-select
        :model-value="filters.severity"
        placeholder="Mọi mức độ"
        clearable
        class="f-severity"
        data-testid="andon-severity"
        @update:model-value="(v: AndonFilters['severity'] | undefined) => update({ severity: v ?? '' })"
      >
        <el-option
          v-for="s in ANDON_SEVERITIES"
          :key="s"
          :label="SEVERITY_META[s].label"
          :value="s"
        >
          <SeverityTag :severity="s" />
        </el-option>
      </el-select>
      <el-button
        v-if="hasFilters"
        link
        type="primary"
        @click="router.replace({ query: {} })"
      >
        Xoá bộ lọc
      </el-button>
    </div>

    <div
      v-if="store.error"
      class="panel state"
    >
      <el-result
        icon="error"
        title="Không tải được danh sách cảnh báo"
        :sub-title="store.error.message"
      >
        <template #extra>
          <el-button
            type="primary"
            @click="store.reload()"
          >
            Thử lại
          </el-button>
        </template>
      </el-result>
    </div>

    <template v-else>
      <div class="panel">
        <el-table
          v-loading="store.loading"
          :data="store.items"
          row-key="id"
          class="table"
          :row-class-name="rowClass"
          data-testid="andon-table"
          @row-click="store.open"
        >
          <template #empty>
            <el-empty
              :description="hasFilters ? 'Không có cảnh báo nào khớp bộ lọc' : 'Không có cảnh báo nào'"
              :image-size="80"
            />
          </template>
          <el-table-column
            label="Mức độ"
            width="150"
          >
            <template #default="{ row }">
              <SeverityTag :severity="row.severity" />
            </template>
          </el-table-column>
          <el-table-column
            label="Mã"
            width="100"
          >
            <template #default="{ row }">
              <span class="mono">{{ row.id }}</span>
            </template>
          </el-table-column>
          <el-table-column
            label="Máy"
            width="100"
          >
            <template #default="{ row }">
              <router-link
                :to="{ name: 'machine-detail', params: { id: row.machineId } }"
                class="mono link"
                @click.stop
              >
                {{ row.machineId }}
              </router-link>
            </template>
          </el-table-column>
          <el-table-column
            label="Loại"
            width="140"
          >
            <template #default="{ row }">
              {{ ALERT_TYPE_LABELS[(row as AndonAlert).type] ?? row.type }}
            </template>
          </el-table-column>
          <el-table-column
            label="Nội dung"
            prop="message"
            min-width="180"
            show-overflow-tooltip
          />
          <el-table-column
            label="Trạng thái"
            width="130"
          >
            <template #default="{ row }">
              <AlertStatusTag :status="row.status" />
            </template>
          </el-table-column>
          <el-table-column
            label="Thời điểm"
            width="160"
          >
            <template #default="{ row }">
              <div class="num">
                {{ formatDateTime(row.createdAt) }}
              </div>
              <div
                v-if="row.status !== 'RESOLVED'"
                class="muted small"
              >
                {{ ageOf(row as AndonAlert) }} trước
              </div>
            </template>
          </el-table-column>
          <el-table-column
            label="Thao tác"
            width="200"
            align="right"
          >
            <template #default="{ row }">
              <div
                class="row-actions"
                @click.stop
              >
                <el-button
                  size="small"
                  type="warning"
                  plain
                  :icon="Check"
                  :disabled="!andonActionsFor(row.status).acknowledge || !!store.pending[row.id]"
                  :loading="store.pending[row.id] === 'acknowledge'"
                  data-testid="andon-ack"
                  @click="acknowledge(row as AndonAlert)"
                >
                  Xác nhận
                </el-button>
                <el-button
                  size="small"
                  type="success"
                  plain
                  :icon="CircleCheck"
                  :disabled="!andonActionsFor(row.status).resolve || !!store.pending[row.id]"
                  :loading="store.pending[row.id] === 'resolve'"
                  data-testid="andon-resolve"
                  @click="resolving = row as AndonAlert"
                >
                  Xử lý
                </el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>
      </div>

      <div
        v-if="store.total > 0"
        class="pager"
      >
        <el-pagination
          background
          layout="total, sizes, prev, pager, next"
          :total="store.total"
          :current-page="filters.page"
          :page-size="filters.size"
          :page-sizes="[...ANDON_PAGE_SIZES]"
          @current-change="(p: number) => update({ page: p })"
          @size-change="(s: number) => update({ size: s, page: 1 })"
        />
      </div>
    </template>

    <el-drawer
      :model-value="!!detail"
      :title="detail ? `Cảnh báo ${detail.id}` : ''"
      size="420px"
      class="fp-drawer"
      data-testid="andon-drawer"
      @close="store.close()"
    >
      <template v-if="detail">
        <div class="drawer-tags">
          <SeverityTag
            :severity="detail.severity"
            size="large"
          />
          <AlertStatusTag
            :status="detail.status"
            size="large"
          />
        </div>
        <p class="drawer-msg">
          {{ detail.message }}
        </p>
        <dl class="facts">
          <dt>Máy</dt>
          <dd>
            <router-link
              :to="{ name: 'machine-detail', params: { id: detail.machineId } }"
              class="mono link"
            >
              {{ detail.machineId }}
            </router-link>
          </dd>
          <dt>Loại</dt>
          <dd>{{ ALERT_TYPE_LABELS[detail.type] ?? detail.type }} <span class="muted mono">({{ detail.type }})</span></dd>
          <dt>Phát sinh</dt>
          <dd class="num">
            {{ formatDateTime(detail.createdAt) }}
          </dd>
          <dt>Xác nhận</dt>
          <dd>
            <template v-if="detail.acknowledgedAt">
              <span class="num">{{ formatDateTime(detail.acknowledgedAt) }}</span> · {{ userLabel(detail.acknowledgedBy) }}
            </template>
            <span
              v-else
              class="muted"
            >Chưa</span>
          </dd>
          <dt>Xử lý</dt>
          <dd>
            <template v-if="detail.resolvedAt">
              <span class="num">{{ formatDateTime(detail.resolvedAt) }}</span> · {{ userLabel(detail.resolvedBy) }}
            </template>
            <span
              v-else
              class="muted"
            >Chưa</span>
          </dd>
          <template v-if="detail.resolutionNote">
            <dt>Ghi chú</dt>
            <dd class="note">
              {{ detail.resolutionNote }}
            </dd>
          </template>
        </dl>
        <div class="drawer-actions">
          <el-button
            type="warning"
            size="large"
            :icon="Check"
            :disabled="!andonActionsFor(detail.status).acknowledge || !!store.pending[detail.id]"
            :loading="store.pending[detail.id] === 'acknowledge'"
            @click="acknowledge(detail)"
          >
            Xác nhận
          </el-button>
          <el-button
            type="success"
            size="large"
            :icon="CircleCheck"
            :disabled="!andonActionsFor(detail.status).resolve || !!store.pending[detail.id]"
            :loading="store.pending[detail.id] === 'resolve'"
            @click="resolving = detail"
          >
            Xử lý
          </el-button>
        </div>
      </template>
    </el-drawer>

    <ResolveAlertDialog
      :alert="resolving"
      :loading="!!resolving && store.pending[resolving.id] === 'resolve'"
      @confirm="confirmResolve"
      @close="resolving = null"
    />
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;

.open-count {
  color: #d93025;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 12px;
  margin-bottom: 12px;
}

.f-severity {
  width: 190px;
}

.small {
  font-size: 12px;
}

.link {
  color: var(--el-color-primary);
  text-decoration: none;
  font-weight: 600;

  &:hover {
    text-decoration: underline;
  }
}

.row-actions {
  display: inline-flex;
  gap: 4px;
}

.table {
  border-radius: $radius;

  :deep(.clickable) {
    cursor: pointer;
  }

  // Alert OPEN: vạch màu bên trái theo mức độ (bổ sung cho icon + chữ, không thay thế).
  :deep(.is-open td:first-child) {
    box-shadow: inset 3px 0 0 var(--sev);
  }

  :deep(.sev-critical) {
    --sev: #d93025;
  }

  :deep(.sev-warning) {
    --sev: #c76b00;
  }

  :deep(.sev-info) {
    --sev: #3b82c4;
  }

  :deep(th.el-table__cell) {
    background: #f7f9fb;
    color: $text-muted;
    font-weight: 600;
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }
}

.state {
  padding: 24px;
}

.pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 14px;
  overflow-x: auto;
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
