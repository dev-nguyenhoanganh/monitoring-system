<script setup lang="ts">
import type {
  DashboardSummary,
  DowntimeEntry,
  MachineTimelineRow,
  OeeResult,
  ProductionLine,
  ProductionPoint,
  ProductionWaterfall,
} from '@factory-pulse/contracts';
import { InfoFilled, Refresh } from '@element-plus/icons-vue';
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useDebounceFn } from '@/composables/useDebounceFn';
import { useThrottledComputed } from '@/composables/useThrottledComputed';
import { MACHINE_STATUS_META } from '@/features/machines/status';
import { useRealtimeEvent, useRealtimeState, useResync } from '@/realtime';
import { dashboardApi } from '@/services/api/dashboard';
import { machinesApi } from '@/services/api/machines';
import { toAppError, type AppError } from '@/services/errors';
import { useMachineFeed } from '@/stores/machines';
import { formatNumber, formatTime } from '@/utils/format';
import DowntimeParetoChart from './components/DowntimeParetoChart.vue';
import MachineStatusTimelineChart from './components/MachineStatusTimelineChart.vue';
import KpiCard from './components/KpiCard.vue';
import MachineStatusGrid from './components/MachineStatusGrid.vue';
import OeeTrendChart from './components/OeeTrendChart.vue';
import ProductionTrendChart from './components/ProductionTrendChart.vue';
import ProductionWaterfallChart from './components/ProductionWaterfallChart.vue';
import StatusDonutChart from './components/StatusDonutChart.vue';
import { computeKpis, formatPercent, rangeQuery, TIME_RANGES, type TimeRangeKey } from './metrics';

const SUMMARY_REFRESH_MS = 30_000;
const CHARTS_REFRESH_MS = 60_000;

const route = useRoute();
const router = useRouter();
const store = useMachineFeed();
const rt = useRealtimeState();

// ---------- filter (lưu trên URL để F5/chia sẻ link giữ nguyên) ----------
const lineId = computed(() => (typeof route.query.line === 'string' ? route.query.line : ''));
const range = computed<TimeRangeKey>(() => {
  const r = route.query.range;
  return TIME_RANGES.some((t) => t.key === r) ? (r as TimeRangeKey) : '8h';
});
function setFilter(patch: { line?: string; range?: TimeRangeKey }) {
  const query = { ...route.query, ...patch };
  if (!query.line) delete query.line;
  if (query.range === '8h') delete query.range;
  void router.replace({ query });
}

const lines = shallowRef<ProductionLine[]>([]);
machinesApi
  .lines()
  .then((l) => (lines.value = l))
  .catch(() => {
    /* filter line là tiện ích; lỗi thì để trống */
  });
const lineNames = computed(() => new Map(lines.value.map((l) => [l.id, l.name])));
const allLineKeys = computed(() => lines.value.map((l) => l.id));

// ---------- KPI realtime từ store máy ----------
const machines = computed(() => (lineId.value ? store.list.filter((m) => m.lineId === lineId.value) : store.list));
const kpis = useThrottledComputed(() => computeKpis(machines.value), 500);

// ---------- summary (Andon + OEE) ----------
const summary = shallowRef<DashboardSummary | null>(null);
const summaryError = ref<AppError | null>(null);
let summarySeq = 0;
async function loadSummary() {
  const seq = ++summarySeq;
  try {
    const s = await dashboardApi.summary({ ...rangeQuery(range.value), lineId: lineId.value || undefined });
    if (seq !== summarySeq) return;
    summary.value = s;
    summaryError.value = null;
  } catch (err) {
    if (seq === summarySeq) summaryError.value = toAppError(err);
  }
}
// Andon mới/đã xử lý → cập nhật số cảnh báo sớm hơn chu kỳ 30s (gom nhiều event thành 1 request).
const refreshSummarySoon = useDebounceFn(() => void loadSummary(), 1_500);
useRealtimeEvent('ANDON_ALERT_CREATED', () => refreshSummarySoon());
useRealtimeEvent('ANDON_ALERT_RESOLVED', () => refreshSummarySoon());

// ---------- dữ liệu chart theo khoảng thời gian ----------
const oee = shallowRef<OeeResult[]>([]);
const production = shallowRef<ProductionPoint[]>([]);
const downtime = shallowRef<DowntimeEntry[]>([]);
const timeline = shallowRef<MachineTimelineRow[]>([]);
const waterfall = shallowRef<ProductionWaterfall | null>(null);
const chartsFrom = ref(Date.now());
const chartsLoading = ref(false);
const chartsError = ref<AppError | null>(null);
const chartsAt = ref<number | null>(null);
let chartsSeq = 0;
async function loadCharts() {
  const seq = ++chartsSeq;
  chartsLoading.value = true;
  const q = { ...rangeQuery(range.value), lineId: lineId.value || undefined };
  try {
    const [o, p, d, tl, wf] = await Promise.all([
      dashboardApi.oee({ ...q, groupBy: 'line' }),
      dashboardApi.production(q),
      dashboardApi.downtime(q),
      dashboardApi.timeline(q),
      dashboardApi.waterfall(q),
    ]);
    if (seq !== chartsSeq) return;
    oee.value = o;
    production.value = p;
    downtime.value = d;
    timeline.value = tl;
    waterfall.value = wf;
    chartsFrom.value = Date.parse(q.from);
    chartsError.value = null;
    chartsAt.value = Date.now();
  } catch (err) {
    if (seq === chartsSeq) chartsError.value = toAppError(err);
  } finally {
    if (seq === chartsSeq) chartsLoading.value = false;
  }
}

function reloadAll() {
  void loadSummary();
  void loadCharts();
}
watch([lineId, range], reloadAll, { immediate: true });
// Reconnect WS: store máy tự lấy lại snapshot; số liệu tổng hợp cũng lấy lại.
useResync(reloadAll);

function refreshNow() {
  void store.loadSnapshot();
  reloadAll();
}

let summaryTimer: ReturnType<typeof setInterval> | undefined;
let chartsTimer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  summaryTimer = setInterval(() => void loadSummary(), SUMMARY_REFRESH_MS);
  chartsTimer = setInterval(() => void loadCharts(), CHARTS_REFRESH_MS);
});
onBeforeUnmount(() => {
  clearInterval(summaryTimer);
  clearInterval(chartsTimer);
});

const oeeSimulated = computed(() => oee.value.some((r) => r.simulated));
const currentLineName = computed(() => (lineId.value ? (lineNames.value.get(lineId.value) ?? lineId.value) : 'Tất cả line'));
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>Dashboard sản xuất</h1>
        <p>
          {{ currentLineName }} · số liệu máy cập nhật realtime
          <template v-if="store.lastSnapshotAt">
            · snapshot lúc <span class="num">{{ formatTime(new Date(store.lastSnapshotAt).toISOString()) }}</span>
          </template>
        </p>
      </div>
      <div class="toolbar">
        <el-select
          :model-value="lineId"
          placeholder="Tất cả line"
          class="line-select"
          aria-label="Lọc theo line"
          @update:model-value="(v: string) => setFilter({ line: v })"
        >
          <el-option
            label="Tất cả line"
            value=""
          />
          <el-option
            v-for="l in lines"
            :key="l.id"
            :label="l.name"
            :value="l.id"
          />
        </el-select>
        <el-radio-group
          :model-value="range"
          aria-label="Khoảng thời gian"
          @update:model-value="(v) => setFilter({ range: v as TimeRangeKey })"
        >
          <el-radio-button
            v-for="r in TIME_RANGES"
            :key="r.key"
            :value="r.key"
          >
            {{ r.label }}
          </el-radio-button>
        </el-radio-group>
        <el-button
          :icon="Refresh"
          :loading="chartsLoading || store.loading"
          @click="refreshNow"
        >
          Làm mới
        </el-button>
      </div>
    </div>

    <el-alert
      v-if="store.error && !store.loaded"
      type="error"
      show-icon
      :closable="false"
      :title="`Không tải được danh sách máy: ${store.error.message}`"
      class="gap"
    />

    <!-- KPI (SRS FR-03 widget 1–7) -->
    <div class="kpis">
      <KpiCard
        label="Tổng số máy"
        :value="formatNumber(kpis.total)"
        :sub="`Bảo trì ${kpis.byStatus.MAINTENANCE} · Offline ${kpis.byStatus.OFFLINE}`"
        color="#16202c"
        :loading="!store.loaded"
      />
      <KpiCard
        label="Đang chạy"
        :value="formatNumber(kpis.byStatus.RUNNING)"
        :sub="kpis.total ? `${Math.round((kpis.byStatus.RUNNING / kpis.total) * 100)}% số máy` : undefined"
        :color="MACHINE_STATUS_META.RUNNING.color"
        :loading="!store.loaded"
      />
      <KpiCard
        label="Chờ"
        :value="formatNumber(kpis.byStatus.IDLE)"
        :color="MACHINE_STATUS_META.IDLE.color"
        :loading="!store.loaded"
      />
      <KpiCard
        label="Dừng"
        :value="formatNumber(kpis.byStatus.STOPPED)"
        :color="MACHINE_STATUS_META.STOPPED.color"
        :loading="!store.loaded"
      />
      <KpiCard
        label="Andon đang mở"
        :value="formatNumber(summary?.activeAndonAlerts)"
        sub="Chưa xử lý xong"
        color="#d92d20"
        :loading="!summary"
      />
      <KpiCard
        label="Sản lượng"
        :value="formatNumber(kpis.production)"
        unit="sp"
        sub="Bộ đếm tích luỹ"
        color="#f5a524"
        :loading="!store.loaded"
      />
      <KpiCard
        label="OEE"
        :value="formatPercent(summary?.oee)"
        :sub="summary ? `Cập nhật ${formatTime(summary.generatedAt)}` : undefined"
        color="#2463a6"
        :loading="!summary"
      >
        <template #hint>
          <el-tooltip
            placement="bottom"
            :show-after="100"
          >
            <template #content>
              <div class="oee-tip">
                <b>OEE = Availability × Performance × Quality</b> (SRS FR-10)<br>
                Availability = Operating Time / Planned Production Time<br>
                Performance = Ideal Cycle Time × Total Count / Operating Time<br>
                Quality = Good Count / Total Count<br>
                <em>Số liệu mô phỏng (simulated) từ mock-server, không phải hiệu suất nhà máy thật.</em>
              </div>
            </template>
            <el-icon
              class="hint-icon"
              aria-label="Công thức OEE"
            >
              <InfoFilled />
            </el-icon>
          </el-tooltip>
        </template>
      </KpiCard>
    </div>
    <p
      v-if="summaryError"
      class="inline-error"
    >
      Không tải được số liệu tổng hợp: {{ summaryError.message }} (tự thử lại sau 30 giây)
    </p>

    <div class="row row-grid">
      <section class="panel box">
        <div class="box-head">
          <h2>Trạng thái máy <span class="muted count">({{ machines.length }} máy)</span></h2>
          <span class="muted hint">Bấm vào ô để xem chi tiết máy</span>
        </div>
        <div
          v-if="!store.loaded"
          v-loading="true"
          class="grid-skeleton"
        />
        <MachineStatusGrid
          v-else
          :machines="machines"
          :counts="kpis.byStatus"
          :line-names="lineNames"
        />
      </section>
      <section class="panel box">
        <div class="box-head">
          <h2>Phân bố trạng thái</h2>
          <span
            class="live"
            :class="{ off: rt.status !== 'open' }"
          ><span class="pulse" />{{ rt.status === 'open' ? 'Live' : 'Tạm dừng' }}</span>
        </div>
        <StatusDonutChart
          :counts="kpis.byStatus"
          :total="kpis.total"
        />
      </section>
    </div>

    <el-alert
      v-if="chartsError"
      type="warning"
      show-icon
      :closable="false"
      :title="`Không tải được dữ liệu biểu đồ: ${chartsError.message}`"
      class="gap"
    />

    <div class="row row-half">
      <section class="panel box">
        <div class="box-head">
          <h2>OEE trend theo line</h2>
          <el-tag
            v-if="oeeSimulated"
            size="small"
            type="info"
            disable-transitions
          >
            Simulated
          </el-tag>
        </div>
        <OeeTrendChart
          :results="oee"
          :all-keys="allLineKeys"
          :loading="chartsLoading && !oee.length"
        />
      </section>
      <section class="panel box">
        <div class="box-head">
          <h2>Production trend</h2>
          <el-tag
            size="small"
            type="info"
            disable-transitions
          >
            Simulated
          </el-tag>
        </div>
        <ProductionTrendChart
          :points="production"
          :loading="chartsLoading && !production.length"
        />
      </section>
    </div>

    <div class="row row-half">
      <section class="panel box">
        <div class="box-head">
          <h2>Downtime Pareto <span class="muted count">(theo lý do dừng)</span></h2>
          <span
            v-if="chartsAt"
            class="muted hint"
          >Cập nhật <span class="num">{{ formatTime(new Date(chartsAt).toISOString()) }}</span> · tự làm mới mỗi 60 giây</span>
        </div>
        <DowntimeParetoChart
          :entries="downtime"
          :loading="chartsLoading && !downtime.length"
        />
      </section>
      <section class="panel box">
        <div class="box-head">
          <h2>Production Waterfall <span class="muted count">(kế hoạch → tổn thất OEE → đạt)</span></h2>
          <el-tag
            v-if="waterfall?.simulated"
            size="small"
            type="info"
            disable-transitions
          >
            Simulated
          </el-tag>
        </div>
        <ProductionWaterfallChart
          :data="waterfall"
          :loading="chartsLoading && !waterfall"
        />
      </section>
    </div>

    <section class="panel box">
      <div class="box-head">
        <h2>Machine Status Timeline <span class="muted count">({{ timeline.length }} máy)</span></h2>
        <span class="muted hint">Mock chỉ có lịch sử từ lúc server khởi động · di chuột vào thanh để xem thời lượng</span>
      </div>
      <MachineStatusTimelineChart
        :rows="timeline"
        :from-ms="chartsFrom"
        :now-ms="chartsAt ?? chartsFrom"
        :loading="chartsLoading && !timeline.length"
      />
    </section>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;

.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.line-select {
  width: 150px;
}

.gap {
  margin-bottom: 12px;
}

.kpis {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 12px;
  margin-bottom: 12px;

  @media (max-width: 640px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
}

.hint-icon {
  color: $text-muted;
  cursor: help;
}

.oee-tip {
  line-height: 1.6;
  max-width: 360px;
}

.inline-error {
  margin: -4px 0 12px;
  color: var(--el-color-danger);
  font-size: 13px;
}

.row {
  display: grid;
  gap: 12px;
  margin-bottom: 12px;
}

.row-grid {
  grid-template-columns: minmax(0, 8fr) minmax(0, 4fr);

  @media (max-width: 1100px) {
    grid-template-columns: 1fr;
  }
}

.row-half {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);

  @media (max-width: 1100px) {
    grid-template-columns: 1fr;
  }
}

.box {
  padding: 14px 16px;
  min-width: 0;
}

.box-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;

  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 650;
  }
}

.count {
  font-weight: 400;
  font-size: 13px;
}

.hint {
  font-size: 12px;
}

.grid-skeleton {
  min-height: 220px;
}

.live {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #1f9d55;

  &.off {
    color: $text-muted;

    .pulse {
      background: $text-muted;
      animation: none;
    }
  }
}

.pulse {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #1f9d55;
  animation: pulse 1.6s ease-out infinite;
}

@keyframes pulse {
  0% {
    box-shadow: 0 0 0 0 rgb(31 157 85 / 45%);
  }

  100% {
    box-shadow: 0 0 0 8px rgb(31 157 85 / 0%);
  }
}
</style>
