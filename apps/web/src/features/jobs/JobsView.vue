<script setup lang="ts">
import type { Job, JobAction, Machine } from '@factory-pulse/contracts';
import { Refresh } from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { usePolling } from '@/composables/usePolling';
import { useIsPhone } from '@/composables/useMediaQuery';
import { useRealtime, useResync } from '@/realtime';
import { machinesApi } from '@/services/api/machines';
import { toAppError } from '@/services/errors';
import { useAuthStore } from '@/stores/auth';
import { useJobsStore } from '@/stores/jobs';
import { formatDateTime, formatNumber } from '@/utils/format';
import JobDetail from './components/JobDetail.vue';
import JobStatusTag from './components/JobStatusTag.vue';
import PauseReasonDialog from './components/PauseReasonDialog.vue';
import {
  JOB_ACTION_LABELS,
  JOB_PAGE_SIZES,
  JOB_STATUS_META,
  JOB_STATUSES,
  jobFiltersToQuery,
  jobProgress,
  parseJobFilters,
  type JobFilters,
} from './job-actions';

/** Điện thoại: ẩn cột phụ, bấm vào dòng để xem đầy đủ. */
const isPhone = useIsPhone();
/** Lưới an toàn khi lỡ event WS; cập nhật chính đến từ kênh `jobs`. */
const SAFETY_POLL_MS = 60_000;

const route = useRoute();
const router = useRouter();
const store = useJobsStore();
const auth = useAuthStore();

/** Chỉ Operator được thao tác (API trả 403 cho role khác). Supervisor/Admin xem read-only. */
const isOperator = computed(() => auth.roles.includes('OPERATOR'));

// ---------- filter ↔ URL ----------
const filters = computed(() => parseJobFilters(route.query));
const openId = computed(() => {
  const v = route.query.id;
  return (Array.isArray(v) ? v[0] : v) ?? '';
});

// So sánh theo chuỗi để mở/đóng drawer (đổi `?id=`) không làm tải lại list.
watch(
  () => JSON.stringify(jobFiltersToQuery(filters.value)),
  () => {
    if (route.name === 'jobs') void store.setFilters(filters.value);
  },
  { immediate: true },
);
watch(
  openId,
  (id) => {
    if (route.name !== 'jobs') return;
    if (id) void store.openById(id);
    else store.close();
  },
  { immediate: true },
);
onBeforeUnmount(() => store.close());

function update(patch: Partial<JobFilters>) {
  const next = { ...filters.value, ...('page' in patch ? {} : { page: 1 }), ...patch };
  void router.replace({ query: jobFiltersToQuery(next, openId.value ? { id: openId.value } : {}) });
}
function openJob(job: Job) {
  void router.replace({ query: { ...route.query, id: job.id } });
}
function closeJob() {
  const rest = { ...route.query };
  delete rest.id;
  void router.replace({ query: rest });
}
const hasFilters = computed(() => !!(filters.value.status || filters.value.machineId || filters.value.mine));

// Realtime: JOB_STATUS_CHANGED mang Job đầy đủ → upsert vào list + drawer. Sau reconnect lấy lại snapshot.
useRealtime('jobs', (msg) => {
  if (msg.type === 'JOB_STATUS_CHANGED') store.upsertJob(msg.payload);
});
const resync = () => Promise.all([store.reload({ silent: true }), store.refreshCurrent()]);
useResync(() => void resync());
usePolling(resync, SAFETY_POLL_MS);

// Danh sách máy cho filter (operator: 10 máy được giao).
const machines = shallowRef<Machine[]>([]);
machinesApi
  .list({ page: 1, size: 200 })
  .then((p) => (machines.value = p.items))
  .catch(() => {
    /* filter máy chỉ là tiện ích */
  });

// ---------- thao tác Operator ----------
const job = computed(() => store.current);
const busyAction = computed(() => (job.value ? store.pending[job.value.id] : undefined));

async function send(target: Job, action: JobAction, reasonCode?: string): Promise<boolean> {
  try {
    const updated = await store.runAction(target.id, action, reasonCode);
    if (updated) ElMessage.success(`${JOB_ACTION_LABELS[action]} ${updated.code}: ${JOB_STATUS_META[updated.status].label}`);
    return !!updated;
  } catch (err) {
    const e = toAppError(err);
    const prefix = e.status === 409 ? 'Không thực hiện được (trạng thái đã thay đổi)' : `Lỗi ${JOB_ACTION_LABELS[action].toLowerCase()}`;
    ElMessage.error({ message: `${prefix}: ${e.message}`, duration: 6000, showClose: true });
    return false;
  }
}

const pausing = shallowRef<Job | null>(null);
const pauseSending = ref<string | null>(null);
const reasonsError = ref<string | null>(null);

async function loadReasons() {
  reasonsError.value = null;
  try {
    await store.loadReasons();
  } catch (err) {
    reasonsError.value = `Không tải được lý do dừng: ${toAppError(err).message}`;
  }
}

async function onAction(action: JobAction) {
  const target = job.value;
  if (!target || busyAction.value) return;
  if (action === 'PAUSE') {
    pausing.value = target;
    void loadReasons();
    return;
  }
  if (action === 'STOP') {
    try {
      await ElMessageBox.confirm(
        `Kết thúc ${target.code}? Job sẽ chuyển sang Hoàn thành và không thể chạy lại.`,
        'Kết thúc Job',
        { confirmButtonText: 'Kết thúc', cancelButtonText: 'Huỷ', type: 'warning', confirmButtonClass: 'el-button--danger' },
      );
    } catch {
      return; // huỷ
    }
  }
  await send(target, action);
}

async function pickReason(code: string) {
  const target = pausing.value;
  if (!target || pauseSending.value) return;
  pauseSending.value = code;
  await send(target, 'PAUSE', code);
  pauseSending.value = null;
  pausing.value = null;
}

const reasonLabel = (code: string | null) => (code ? (store.reasonLabels.get(code) ?? code) : '—');
// Cần nhãn lý do pause cho Job đang PAUSED → tải danh sách một lần.
watch(
  () => job.value?.pauseReasonCode,
  (code) => {
    if (code) void store.loadReasons().catch(() => undefined);
  },
  { immediate: true },
);
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>Jobs</h1>
        <p>
          {{ isOperator ? 'Job trên các máy được phân công cho bạn' : 'Theo dõi Job (chỉ xem — thao tác do Operator thực hiện)' }}
          · <span class="num">{{ store.total }}</span> Job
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
      <el-select
        :model-value="filters.status"
        placeholder="Mọi trạng thái"
        clearable
        class="f-status"
        data-testid="job-status-filter"
        @update:model-value="(v: JobFilters['status'] | undefined) => update({ status: v ?? '' })"
      >
        <el-option
          v-for="s in JOB_STATUSES"
          :key="s"
          :label="JOB_STATUS_META[s].label"
          :value="s"
        >
          <JobStatusTag :status="s" />
        </el-option>
      </el-select>
      <el-select
        :model-value="filters.machineId"
        placeholder="Mọi máy"
        clearable
        filterable
        class="f-machine"
        @update:model-value="(v: string | undefined) => update({ machineId: v ?? '' })"
      >
        <el-option
          v-for="m in machines"
          :key="m.id"
          :label="`${m.code} · ${m.name}`"
          :value="m.id"
        />
      </el-select>
      <el-switch
        v-if="isOperator"
        :model-value="filters.mine"
        active-text="Của tôi"
        data-testid="job-mine"
        @update:model-value="(v) => update({ mine: !!v })"
      />
      <el-button
        v-if="hasFilters"
        link
        type="primary"
        @click="router.replace({ query: openId ? { id: openId } : {} })"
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
        title="Không tải được danh sách Job"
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
          :row-class-name="({ row }: { row: Job }) => (row.id === openId ? 'clickable is-current' : 'clickable')"
          data-testid="job-table"
          @row-click="openJob"
        >
          <template #empty>
            <el-empty
              :description="hasFilters ? 'Không có Job nào khớp bộ lọc' : 'Chưa có Job nào'"
              :image-size="80"
            />
          </template>
          <el-table-column
            label="Mã Job"
            width="110"
          >
            <template #default="{ row }">
              <span class="mono strong">{{ row.code }}</span>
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
            v-if="!isPhone"
            label="Sản phẩm"
            prop="productCode"
            min-width="110"
          />
          <el-table-column
            label="Trạng thái"
            width="130"
          >
            <template #default="{ row }">
              <JobStatusTag :status="row.status" />
            </template>
          </el-table-column>
          <el-table-column
            label="Tiến độ"
            min-width="220"
          >
            <template #default="{ row }">
              <div class="progress-cell">
                <el-progress
                  :percentage="jobProgress(row as Job)"
                  :show-text="false"
                  :stroke-width="8"
                  :color="JOB_STATUS_META[(row as Job).status].color"
                />
                <span class="num muted">{{ formatNumber(row.actualQuantity) }}/{{ formatNumber(row.plannedQuantity) }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column
            v-if="!isPhone"
            label="Bắt đầu"
            width="140"
          >
            <template #default="{ row }">
              <span class="num">{{ formatDateTime(row.startTime) }}</span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="!isPhone"
            label="Kết thúc"
            width="140"
          >
            <template #default="{ row }">
              <span class="num">{{ formatDateTime(row.endTime) }}</span>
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
          :page-sizes="[...JOB_PAGE_SIZES]"
          @current-change="(p: number) => update({ page: p })"
          @size-change="(s: number) => update({ size: s, page: 1 })"
        />
      </div>
    </template>

    <el-drawer
      :model-value="!!openId"
      :title="job ? `Job ${job.code}` : `Job ${openId}`"
      :size="isPhone ? '100%' : '440px'"
      class="fp-drawer"
      data-testid="job-drawer"
      @close="closeJob"
    >
      <div
        v-if="store.currentLoading"
        v-loading="true"
        class="drawer-loading"
      />
      <el-result
        v-else-if="store.currentError"
        icon="warning"
        :title="store.currentError.status === 404 ? 'Không tìm thấy Job' : 'Không tải được Job'"
        :sub-title="store.currentError.message"
      />
      <template v-else-if="job">
        <JobDetail
          :job="job"
          :is-operator="isOperator"
          :busy-action="busyAction"
          :pause-reason-label="reasonLabel(job.pauseReasonCode)"
          :current-user-id="auth.user?.id"
          :current-user-name="auth.user?.displayName"
          @action="onAction"
        />
      </template>
    </el-drawer>

    <PauseReasonDialog
      :job="pausing"
      :reasons="store.reasons"
      :sending="pauseSending"
      :error="reasonsError"
      @pick="pickReason"
      @retry="loadReasons"
      @close="pausing = null"
    />
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 12px;
  margin-bottom: 12px;
}

.f-status {
  width: 180px;
}

.f-machine {
  width: 240px;
}

.strong {
  font-weight: 650;
}

.link {
  color: var(--el-color-primary);
  text-decoration: none;
  font-weight: 600;

  &:hover {
    text-decoration: underline;
  }
}

.progress-cell {
  display: flex;
  align-items: center;
  gap: 10px;

  .el-progress {
    flex: 1;
  }

  span {
    font-size: 12px;
    white-space: nowrap;
  }
}

.table {
  border-radius: $radius;

  :deep(.clickable) {
    cursor: pointer;
  }

  :deep(.is-current td) {
    background: var(--el-color-primary-light-9) !important;
  }

  :deep(th.el-table__cell) {
    background: rgb(255 255 255 / 45%);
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

.drawer-loading {
  height: 200px;
}
</style>
