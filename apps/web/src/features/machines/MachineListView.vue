<script setup lang="ts">
import { MACHINE_STATUSES, type Machine, type ProductionLine } from '@factory-pulse/contracts';
import { Grid, List, Refresh, Search } from '@element-plus/icons-vue';
import { computed, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useIsPhone } from '@/composables/useMediaQuery';
import MachineStatusTag from '@/components/MachineStatusTag.vue';
import { useDebounceFn } from '@/composables/useDebounceFn';
import { machinesApi } from '@/services/api/machines';
import { toAppError, type AppError } from '@/services/errors';
import { useAuthStore } from '@/stores/auth';
import { formatNumber, formatTime } from '@/utils/format';
import { readJson, writeJson } from '@/utils/storage';
import { filtersToApi, filtersToQuery, PAGE_SIZES, parseFilters, type MachineFilters } from './list-query';
import { MACHINE_STATUS_META } from './status';

/** Điện thoại: ẩn cột phụ, bấm vào dòng để xem đầy đủ. */
const isPhone = useIsPhone();
const TEMP_HIGH = 85;

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const filters = computed(() => parseFilters(route.query));

// ---------- dữ liệu ----------
const items = shallowRef<Machine[]>([]);
const total = ref(0);
const loading = ref(false);
const error = ref<AppError | null>(null);
let requestSeq = 0;

async function load() {
  const seq = ++requestSeq;
  loading.value = true;
  error.value = null;
  try {
    const page = await machinesApi.list(filtersToApi(filters.value));
    if (seq !== requestSeq) return; // response cũ về muộn → bỏ
    items.value = page.items;
    total.value = page.total;
  } catch (err) {
    if (seq !== requestSeq) return;
    error.value = toAppError(err);
    items.value = [];
    total.value = 0;
  } finally {
    if (seq === requestSeq) loading.value = false;
  }
}

watch(
  () => route.query,
  () => {
    if (route.name === 'machines') void load();
  },
  { immediate: true },
);

const lines = shallowRef<ProductionLine[]>([]);
machinesApi
  .lines()
  .then((l) => (lines.value = l))
  .catch(() => {
    /* filter line chỉ là tiện ích, lỗi thì để trống */
  });
const lineName = computed(() => new Map(lines.value.map((l) => [l.id, l.name])));

// ---------- filter ↔ URL ----------
function update(patch: Partial<MachineFilters>) {
  // Đổi filter thì quay về trang 1.
  const next = { ...filters.value, ...('page' in patch ? {} : { page: 1 }), ...patch };
  void router.replace({ query: filtersToQuery(next) });
}

const search = ref(filters.value.q);
const pushSearch = useDebounceFn((q: string) => update({ q: q.trim() }), 350);
watch(search, (q) => pushSearch(q));
// URL đổi từ ngoài (back/forward) → đồng bộ lại ô search.
watch(
  () => filters.value.q,
  (q) => {
    if (q !== search.value.trim()) search.value = q;
  },
);

const hasFilters = computed(() => !!(filters.value.q || filters.value.lineId || filters.value.status));
function resetFilters() {
  pushSearch.cancel();
  search.value = '';
  void router.replace({ query: {} });
}

// ---------- hiển thị ----------
type ViewMode = 'table' | 'grid';
const VIEW_KEY = 'fp.machineView';
const view = ref<ViewMode>(readJson<ViewMode>(VIEW_KEY) === 'grid' ? 'grid' : 'table');
watch(view, (v) => writeJson(VIEW_KEY, v));

function open(m: Machine) {
  void router.push({ name: 'machine-detail', params: { id: m.id } });
}

const subtitle = computed(() =>
  auth.primaryRole === 'OPERATOR' ? 'Các máy được phân công cho bạn' : 'Toàn bộ máy trong các nhà máy bạn được phép xem',
);
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>Danh sách máy</h1>
        <p>{{ subtitle }} · <span class="num">{{ total }}</span> máy</p>
      </div>
      <div class="head-actions">
        <el-radio-group
          v-model="view"
          size="default"
        >
          <el-radio-button value="table">
            <el-icon><List /></el-icon>
          </el-radio-button>
          <el-radio-button value="grid">
            <el-icon><Grid /></el-icon>
          </el-radio-button>
        </el-radio-group>
        <el-button
          :icon="Refresh"
          :loading="loading"
          @click="load"
        >
          Làm mới
        </el-button>
      </div>
    </div>

    <div class="panel toolbar">
      <el-input
        v-model="search"
        :prefix-icon="Search"
        clearable
        placeholder="Tìm theo mã hoặc tên máy"
        class="f-search"
        data-testid="machine-search"
      />
      <el-select
        :model-value="filters.lineId"
        placeholder="Tất cả line"
        clearable
        class="f-line"
        @update:model-value="(v: string | undefined) => update({ lineId: v ?? '' })"
      >
        <el-option
          v-for="l in lines"
          :key="l.id"
          :label="l.name"
          :value="l.id"
        />
      </el-select>
      <el-select
        :model-value="filters.status"
        placeholder="Tất cả trạng thái"
        clearable
        class="f-status"
        @update:model-value="(v: MachineFilters['status'] | undefined) => update({ status: v ?? '' })"
      >
        <el-option
          v-for="s in MACHINE_STATUSES"
          :key="s"
          :label="MACHINE_STATUS_META[s].label"
          :value="s"
        >
          <MachineStatusTag :status="s" />
        </el-option>
      </el-select>
      <el-button
        v-if="hasFilters"
        link
        type="primary"
        @click="resetFilters"
      >
        Xoá bộ lọc
      </el-button>
    </div>

    <div
      v-if="error"
      class="panel state"
    >
      <el-result
        icon="error"
        title="Không tải được danh sách máy"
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

    <template v-else>
      <div
        v-if="view === 'table'"
        class="panel"
      >
        <el-table
          v-loading="loading"
          :data="items"
          row-key="id"
          class="table"
          :row-class-name="() => 'clickable'"
          @row-click="open"
        >
          <template #empty>
            <el-empty
              :description="hasFilters ? 'Không có máy nào khớp bộ lọc' : 'Chưa có máy nào'"
              :image-size="80"
            />
          </template>
          <el-table-column
            label="Mã máy"
            prop="code"
            width="110"
            fixed
          >
            <template #default="{ row }">
              <span class="mono strong">{{ row.code }}</span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="!isPhone"
            label="Tên máy"
            prop="name"
            min-width="160"
            show-overflow-tooltip
          />
          <el-table-column
            v-if="!isPhone"
            label="Line"
            width="90"
          >
            <template #default="{ row }">
              {{ lineName.get(row.lineId) ?? row.lineId }}
            </template>
          </el-table-column>
          <el-table-column
            v-if="!isPhone"
            label="Loại"
            prop="type"
            min-width="130"
            show-overflow-tooltip
          />
          <el-table-column
            v-if="!isPhone"
            label="Vị trí"
            prop="location"
            min-width="110"
            show-overflow-tooltip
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
            label="Nhiệt độ"
            width="100"
            align="right"
          >
            <template #default="{ row }">
              <span
                class="num"
                :class="{ hot: (row.latestTelemetry?.temperature ?? 0) >= TEMP_HIGH }"
              >
                {{ formatNumber(row.latestTelemetry?.temperature, 1) }}<small v-if="row.latestTelemetry"> °C</small>
              </span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="!isPhone"
            label="Tốc độ (sp/h)"
            width="120"
            align="right"
          >
            <template #default="{ row }">
              <span class="num">{{ formatNumber(row.latestTelemetry?.speed) }}</span>
            </template>
          </el-table-column>
          <el-table-column
            label="Sản lượng"
            width="110"
            align="right"
          >
            <template #default="{ row }">
              <span class="num">{{ formatNumber(row.latestTelemetry?.productionCount) }}</span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="!isPhone"
            label="Cập nhật"
            min-width="100"
          >
            <template #default="{ row }">
              <span class="num muted">{{ formatTime(row.updatedAt) }}</span>
            </template>
          </el-table-column>
        </el-table>
      </div>

      <div
        v-else
        v-loading="loading"
        class="grid"
      >
        <el-empty
          v-if="!loading && items.length === 0"
          class="panel grid-empty"
          :description="hasFilters ? 'Không có máy nào khớp bộ lọc' : 'Chưa có máy nào'"
        />
        <button
          v-for="m in items"
          :key="m.id"
          type="button"
          class="panel card"
          :style="{ '--c': MACHINE_STATUS_META[m.status].color }"
          @click="open(m)"
        >
          <div class="card-top">
            <span class="mono strong">{{ m.code }}</span>
            <MachineStatusTag :status="m.status" />
          </div>
          <div class="card-name">
            {{ m.name }}
          </div>
          <div class="muted card-meta">
            {{ lineName.get(m.lineId) ?? m.lineId }} · {{ m.type }} · {{ m.location }}
          </div>
          <dl class="card-stats">
            <div>
              <dt>Nhiệt độ</dt>
              <dd
                class="num"
                :class="{ hot: (m.latestTelemetry?.temperature ?? 0) >= TEMP_HIGH }"
              >
                {{ formatNumber(m.latestTelemetry?.temperature, 1) }}°
              </dd>
            </div>
            <div>
              <dt>Tốc độ</dt>
              <dd class="num">
                {{ formatNumber(m.latestTelemetry?.speed) }}
              </dd>
            </div>
            <div>
              <dt>Sản lượng</dt>
              <dd class="num">
                {{ formatNumber(m.latestTelemetry?.productionCount) }}
              </dd>
            </div>
          </dl>
        </button>
      </div>

      <div
        v-if="total > 0"
        class="pager"
      >
        <el-pagination
          background
          layout="total, sizes, prev, pager, next"
          :total="total"
          :current-page="filters.page"
          :page-size="filters.size"
          :page-sizes="[...PAGE_SIZES]"
          @current-change="(p: number) => update({ page: p })"
          @size-change="(s: number) => update({ size: s, page: 1 })"
        />
      </div>
    </template>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;

.head-actions {
  display: flex;
  gap: 8px;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 12px;
  margin-bottom: 12px;
}

.f-search {
  flex: 1 1 260px;
  max-width: 360px;
}

.f-line {
  width: 160px;
}

.f-status {
  width: 190px;
}

.strong {
  font-weight: 650;
}

.hot {
  color: var(--el-color-danger);
  font-weight: 650;
}

.table {
  border-radius: $radius;

  :deep(.clickable) {
    cursor: pointer;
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

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
  min-height: 120px;
}

.grid-empty {
  grid-column: 1 / -1;
}

.card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 14px 14px 12px;
  border-top: 3px solid var(--c);
  font: inherit;
  text-align: left;
  color: inherit;
  cursor: pointer;
  transition:
    box-shadow 0.15s ease,
    transform 0.15s ease,
    background-color 0.15s ease;

  // Card bấm được: nhấc 2px và sáng hơn khi hover (taste-skill: "a linked card lifts 2px").
  &:hover {
    background-color: rgb(255 255 255 / 82%);
    box-shadow:
      $glass-specular,
      0 14px 30px -12px rgb(16 24 40 / 24%);
    transform: translateY(-2px);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;

    &:hover {
      transform: none;
    }
  }
}

.card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.card-name {
  margin-top: 4px;
  font-weight: 600;
}

.card-meta {
  font-size: 12px;
}

.card-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin: 10px 0 0;
  padding-top: 10px;
  border-top: 1px solid rgb(28 39 51 / 10%);

  dt {
    font-size: 11px;
    color: $text-muted;
  }

  dd {
    margin: 2px 0 0;
    font-weight: 650;
    font-size: 15px;
  }
}

.pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 14px;
  overflow-x: auto;
}
</style>
