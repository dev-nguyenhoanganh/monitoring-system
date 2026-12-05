<script setup lang="ts">
import type {
  Job,
  JobStatus,
  Machine,
  MachineStatusChangedPayload,
  MachineTelemetry,
  MachineTimelineSegment,
  ProductionLine,
} from '@factory-pulse/contracts';
import { ArrowLeft, Refresh } from '@element-plus/icons-vue';
import { computed, ref, shallowRef, watch } from 'vue';
import MachineStatusTag from '@/components/MachineStatusTag.vue';
import { useRealtime, useRealtimeState, useResync, type ServerEventMessage } from '@/realtime';
import { isFreshSequence } from '@factory-pulse/realtime';
import { jobsApi } from '@/services/api/jobs';
import { machinesApi } from '@/services/api/machines';
import { toAppError, type AppError } from '@/services/errors';
import { formatDateTime, formatNumber, formatTime } from '@/utils/format';
import StatusTimeline from './components/StatusTimeline.vue';

const props = defineProps<{ id: string }>();

const machine = shallowRef<Machine | null>(null);
const telemetry = shallowRef<MachineTelemetry[]>([]);
const timeline = shallowRef<MachineTimelineSegment[]>([]);
const job = shallowRef<Job | null>(null);
const line = shallowRef<ProductionLine | null>(null);
const loading = ref(false);
const error = ref<AppError | null>(null);
const loadedAt = ref(Date.now());
let requestSeq = 0;

/** Số dòng telemetry tối đa giữ trên bảng (realtime chèn thêm lên đầu). */
const MAX_TELEMETRY_ROWS = 200;
/** Message WS đến trong lúc đang tải REST (null = không tải). */
let pending: ServerEventMessage[] | null = null;

async function load() {
  const seq = ++requestSeq;
  loading.value = true;
  error.value = null;
  // Message WS đến trong lúc chờ REST: giữ lại, phát lại sau khi có snapshot.
  pending ??= [];
  try {
    const [m, tl, tm] = await Promise.all([
      machinesApi.get(props.id),
      machinesApi.timeline(props.id),
      machinesApi.telemetry(props.id, { limit: 50 }),
    ]);
    // Job và line là thông tin phụ: lỗi thì vẫn hiển thị máy.
    const [j, lines] = await Promise.all([
      m.currentJobId ? jobsApi.get(m.currentJobId).catch(() => null) : Promise.resolve(null),
      machinesApi.lines().catch(() => [] as ProductionLine[]),
    ]);
    if (seq !== requestSeq) return;
    machine.value = m;
    timeline.value = tl;
    telemetry.value = [...tm].reverse(); // mới nhất lên đầu
    job.value = j;
    line.value = lines.find((l) => l.id === m.lineId) ?? null;
    loadedAt.value = Date.now();
  } catch (err) {
    if (seq !== requestSeq) return;
    error.value = toAppError(err);
    if (error.value.status === 404) machine.value = null;
  } finally {
    if (seq === requestSeq) {
      loading.value = false;
      const replay = pending ?? [];
      pending = null;
      replay.forEach(applyMessage);
    }
  }
}

// ---------- realtime (kênh machine:<id>) ----------
const rt = useRealtimeState();

function applyTelemetry(t: MachineTelemetry) {
  const m = machine.value;
  if (!m || t.machineId !== m.id) return;
  if (!isFreshSequence('telemetry', t.sequence, m.latestTelemetry?.sequence)) return;
  machine.value = { ...m, latestTelemetry: t, status: t.status, updatedAt: t.timestamp };
  telemetry.value = [t, ...telemetry.value].slice(0, MAX_TELEMETRY_ROWS);
  loadedAt.value = Date.now();
}

function applyStatus(p: MachineStatusChangedPayload) {
  const m = machine.value;
  if (!m || p.machineId !== m.id) return;
  if (!isFreshSequence('status', p.sequence, m.latestTelemetry?.sequence)) return;
  machine.value = { ...m, status: p.status, updatedAt: p.changedAt };
  // Đóng đoạn đang mở và mở đoạn mới trên timeline.
  const segments = timeline.value.map((s) => (s.to === null ? { ...s, to: p.changedAt } : s));
  timeline.value = [...segments, { status: p.status, from: p.changedAt, to: null }];
}

function applyMessage(msg: ServerEventMessage) {
  if (pending) {
    pending.push(msg);
    return;
  }
  if (msg.type === 'MACHINE_TELEMETRY_UPDATED') applyTelemetry(msg.payload);
  else if (msg.type === 'MACHINE_STATUS_CHANGED') applyStatus(msg.payload);
  else if (msg.type === 'JOB_STATUS_CHANGED' && msg.payload.id === job.value?.id) job.value = msg.payload;
}

useRealtime(() => `machine:${props.id}` as const, applyMessage);
// Reconnect: có thể đã lỡ message → lấy lại snapshot REST.
useResync(() => void load());

watch(() => props.id, load, { immediate: true });

const latest = computed(() => machine.value?.latestTelemetry ?? null);
const notFound = computed(() => error.value?.status === 404);
const defectRate = computed(() => {
  const t = latest.value;
  return t && t.productionCount > 0 ? (t.defectCount / t.productionCount) * 100 : null;
});

const JOB_STATUS_TAG: Record<JobStatus, 'info' | 'success' | 'warning' | 'primary'> = {
  PENDING: 'info',
  RUNNING: 'success',
  PAUSED: 'warning',
  COMPLETED: 'primary',
};
const jobProgress = computed(() =>
  job.value && job.value.plannedQuantity > 0 ? Math.min(100, Math.round((job.value.actualQuantity / job.value.plannedQuantity) * 100)) : 0,
);
</script>

<template>
  <div class="page">
    <router-link
      :to="{ name: 'machines' }"
      class="back"
    ><el-icon><ArrowLeft /></el-icon> Danh sách máy</router-link>

    <div
      v-if="notFound"
      class="panel state"
    >
      <el-result
        icon="warning"
        title="Không tìm thấy máy"
        :sub-title="`Máy ${id} không tồn tại hoặc bạn không được phân công.`"
      >
        <template #extra>
          <el-button
            type="primary"
            @click="$router.push({ name: 'machines' })"
          >
            Về danh sách máy
          </el-button>
        </template>
      </el-result>
    </div>

    <div
      v-else-if="error && !machine"
      class="panel state"
    >
      <el-result
        icon="error"
        title="Không tải được thông tin máy"
        :sub-title="error.message"
      >
        <template #extra>
          <el-button
            type="primary"
            @click="load"
          >
            Thử lại
          </el-button>
        </template>
      </el-result>
    </div>

    <div
      v-else-if="!machine"
      v-loading="true"
      class="panel state skeleton"
    />

    <template v-else>
      <div class="page-head">
        <div>
          <div class="title-row">
            <h1><span class="mono">{{ machine.code }}</span> · {{ machine.name }}</h1>
            <MachineStatusTag
              :status="machine.status"
              size="large"
            />
          </div>
          <p>
            Cập nhật lúc <span class="num">{{ formatTime(new Date(loadedAt).toISOString()) }}</span>
            <span
              v-if="rt.status === 'open'"
              class="live"
            >· realtime</span>
          </p>
        </div>
        <el-button
          :icon="Refresh"
          :loading="loading"
          @click="load"
        >
          Làm mới
        </el-button>
      </div>

      <el-alert
        v-if="error"
        type="error"
        show-icon
        :closable="false"
        :title="`Làm mới thất bại: ${error.message}`"
        class="gap"
      />

      <div class="stats">
        <div class="panel stat">
          <span class="label">Nhiệt độ</span>
          <span
            class="value num"
            :class="{ hot: (latest?.temperature ?? 0) >= 85 }"
          >{{ formatNumber(latest?.temperature, 1) }}<small> °C</small></span>
        </div>
        <div class="panel stat">
          <span class="label">Tốc độ</span>
          <span class="value num">{{ formatNumber(latest?.speed) }}<small> sp/h</small></span>
        </div>
        <div class="panel stat">
          <span class="label">Sản lượng tích luỹ</span>
          <span class="value num">{{ formatNumber(latest?.productionCount) }}</span>
        </div>
        <div class="panel stat">
          <span class="label">Lỗi</span>
          <span class="value num">{{ formatNumber(latest?.defectCount) }}<small v-if="defectRate !== null"> ({{ defectRate.toFixed(2) }}%)</small></span>
        </div>
      </div>

      <div class="cols">
        <section class="panel box">
          <h2>Thông tin máy</h2>
          <el-descriptions
            :column="1"
            border
            size="default"
          >
            <el-descriptions-item label="Machine ID">
              <span class="mono">{{ machine.id }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="Factory">
              {{ machine.factoryId }}
            </el-descriptions-item>
            <el-descriptions-item label="Line">
              {{ line?.name ?? machine.lineId }}
            </el-descriptions-item>
            <el-descriptions-item label="Loại máy">
              {{ machine.type }}
            </el-descriptions-item>
            <el-descriptions-item label="Vị trí">
              {{ machine.location }}
            </el-descriptions-item>
            <el-descriptions-item label="Cập nhật lần cuối">
              <span class="num">{{ formatDateTime(machine.updatedAt) }}</span>
            </el-descriptions-item>
          </el-descriptions>

          <h2 class="sub-h">
            Job hiện tại
          </h2>
          <div
            v-if="job"
            class="job"
          >
            <div class="job-top">
              <router-link
                :to="{ name: 'jobs', query: { id: job.id } }"
                class="mono strong"
              >{{ job.code }}</router-link>
              <el-tag
                :type="JOB_STATUS_TAG[job.status]"
                size="small"
              >
                {{ job.status }}
              </el-tag>
            </div>
            <div class="muted">
              Sản phẩm {{ job.productCode }} · bắt đầu {{ formatDateTime(job.startTime) }}
            </div>
            <el-progress
              :percentage="jobProgress"
              :stroke-width="10"
              class="job-progress"
            >
              <span class="num">{{ formatNumber(job.actualQuantity) }} / {{ formatNumber(job.plannedQuantity) }}</span>
            </el-progress>
          </div>
          <div
            v-else
            class="muted"
          >
            Máy không có Job đang gán.
          </div>
        </section>

        <section class="panel box">
          <h2>Timeline trạng thái</h2>
          <StatusTimeline
            :segments="timeline"
            :now="loadedAt"
          />
        </section>
      </div>

      <section class="panel box">
        <h2>Telemetry gần nhất <span class="muted count">({{ telemetry.length }} bản tin, tối đa {{ MAX_TELEMETRY_ROWS }})</span></h2>
        <el-table
          :data="telemetry"
          row-key="eventId"
          max-height="420"
          size="small"
          class="tm-table"
        >
          <template #empty>
            <el-empty
              description="Chưa có telemetry"
              :image-size="60"
            />
          </template>
          <el-table-column
            label="Thời điểm"
            width="110"
          >
            <template #default="{ row }">
              <span class="num">{{ formatTime(row.timestamp) }}</span>
            </template>
          </el-table-column>
          <el-table-column
            label="Seq"
            prop="sequence"
            width="90"
            align="right"
            class-name="num"
          />
          <el-table-column
            label="Trạng thái"
            width="140"
          >
            <template #default="{ row }">
              <MachineStatusTag :status="row.status" />
            </template>
          </el-table-column>
          <el-table-column
            label="Nhiệt độ (°C)"
            width="120"
            align="right"
          >
            <template #default="{ row }">
              <span class="num">{{ formatNumber(row.temperature, 1) }}</span>
            </template>
          </el-table-column>
          <el-table-column
            label="Tốc độ (sp/h)"
            width="120"
            align="right"
          >
            <template #default="{ row }">
              <span class="num">{{ formatNumber(row.speed) }}</span>
            </template>
          </el-table-column>
          <el-table-column
            label="Sản lượng"
            min-width="110"
            align="right"
          >
            <template #default="{ row }">
              <span class="num">{{ formatNumber(row.productionCount) }}</span>
            </template>
          </el-table-column>
          <el-table-column
            label="Lỗi"
            min-width="80"
            align="right"
          >
            <template #default="{ row }">
              <span class="num">{{ formatNumber(row.defectCount) }}</span>
            </template>
          </el-table-column>
        </el-table>
      </section>
    </template>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;

.back {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 10px;
  color: $text-muted;
  text-decoration: none;
  font-size: 13px;

  &:hover {
    color: var(--el-color-primary);
  }
}

.title-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.state {
  padding: 24px;
}

.skeleton {
  min-height: 240px;
}

.gap {
  margin-bottom: 12px;
}

.stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
  margin-bottom: 12px;
}

.stat {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 14px 16px;

  .label {
    font-size: 12px;
    color: $text-muted;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .value {
    font-size: 26px;
    font-weight: 700;
    letter-spacing: -0.01em;

    small {
      font-size: 13px;
      font-weight: 500;
      color: $text-muted;
    }
  }
}

.hot {
  color: var(--el-color-danger);
}

.cols {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  gap: 12px;
  margin-bottom: 12px;

  @media (max-width: 1100px) {
    grid-template-columns: 1fr;
  }
}

.box {
  padding: 16px;

  h2 {
    margin: 0 0 12px;
    font-size: 15px;
    font-weight: 650;
  }
}

.sub-h {
  margin-top: 20px !important;
}

.count {
  font-weight: 400;
  font-size: 13px;
}

.strong {
  font-weight: 650;
}

.live {
  margin-left: 4px;
  color: #1f9d55;
  font-weight: 600;
}

.job {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  border: 1px solid $border;
  border-radius: 6px;
  background: #fafbfc;
}

.job-top {
  display: flex;
  align-items: center;
  gap: 8px;

  a {
    color: var(--el-color-primary);
    text-decoration: none;
  }
}

.job-progress {
  margin-top: 4px;
}
</style>
