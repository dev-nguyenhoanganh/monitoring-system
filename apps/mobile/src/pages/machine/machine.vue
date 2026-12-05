<template>
  <view class="page">
    <AlertBanner />
    <view
      v-if="!machine"
      class="empty"
      :class="{ 'error-text': error }"
    >
      {{ error || 'Đang tải…' }}
    </view>
    <template v-else>
      <view class="card">
        <view class="row">
          <text
            class="code"
            data-testid="machine-code"
          >
            {{ machine.code }}
          </text>
          <text
            class="status"
            :class="machine.status.toLowerCase()"
          >
            {{ MACHINE_LABEL[machine.status] }}
          </text>
        </view>
        <text class="muted">
          {{ machine.name }} · {{ machine.location }}
        </text>
        <view
          v-if="machine.latestTelemetry"
          class="telemetry"
        >
          <view>
            <text class="muted">
              Nhiệt độ
            </text><text class="v">
              {{ machine.latestTelemetry.temperature.toFixed(1) }}°C
            </text>
          </view>
          <view>
            <text class="muted">
              Tốc độ
            </text><text class="v">
              {{ machine.latestTelemetry.speed.toFixed(0) }}/ph
            </text>
          </view>
          <view>
            <text class="muted">
              Sản lượng
            </text><text class="v">
              {{ machine.latestTelemetry.productionCount }}
            </text>
          </view>
        </view>
      </view>

      <view class="section-title">
        Job trên máy này
      </view>
      <view
        v-if="machineJobs.length === 0"
        class="empty"
      >
        Không có Job
      </view>
      <JobCard
        v-for="job in machineJobs"
        :key="job.id"
        :job="job"
        @open="openJob"
      />
    </template>
  </view>
</template>

<script setup lang="ts">
import type { Job, Machine, MachineStatus } from '@factory-pulse/contracts';
import { onLoad, onPullDownRefresh, onShow } from '@dcloudio/uni-app';
import { ref } from 'vue';
import AlertBanner from '@/components/AlertBanner.vue';
import JobCard from '@/components/JobCard.vue';
import { sortJobs } from '@/features/jobs/job-actions';
import { api } from '@/services/client';
import { describeError, toAppError } from '@/services/errors';
import { localStore } from '@/offline';
import { useJobsStore } from '@/stores/jobs';
import { requireSession } from '@/stores/session';

// Chữ + màu (không chỉ màu) để phân biệt trạng thái máy.
const MACHINE_LABEL: Record<MachineStatus, string> = {
  RUNNING: '▶ Đang chạy',
  IDLE: '○ Chờ',
  STOPPED: '■ Dừng',
  MAINTENANCE: '🔧 Bảo trì',
  OFFLINE: '✕ Mất kết nối',
};

const jobsStore = useJobsStore();
const machineId = ref('');
const machine = ref<Machine | null>(null);
const machineJobs = ref<Job[]>([]);
const error = ref('');

onLoad((query) => {
  machineId.value = decodeURIComponent(String(query?.id ?? ''));
});

async function load(): Promise<void> {
  error.value = '';
  try {
    const [m, page] = await Promise.all([api.machines.get(machineId.value), api.jobs.list({ machineId: machineId.value, size: 50 })]);
    machine.value = m;
    void localStore.saveMachine(m); // local_machine_cache: xem được khi offline
    page.items.forEach((j) => jobsStore.upsert(j));
    machineJobs.value = sortJobs(page.items);
    uni.setNavigationBarTitle({ title: `Máy ${m.code}` });
  } catch (e) {
    const cached = toAppError(e).isNetwork ? await localStore.getMachine(machineId.value) : null;
    if (!cached) {
      error.value = describeError(e);
      return;
    }
    // Offline: thông tin máy lần xem gần nhất + Job của máy có trong bộ nhớ.
    machine.value = cached;
    machineJobs.value = sortJobs((await localStore.listJobs()).filter((j) => j.machineId === cached.id));
    uni.setNavigationBarTitle({ title: `Máy ${cached.code} (offline)` });
  }
}

onShow(() => {
  if (requireSession() && machineId.value) void load();
});

onPullDownRefresh(async () => {
  await load();
  uni.stopPullDownRefresh();
});

function openJob(job: Job): void {
  uni.navigateTo({ url: `/pages/job-detail/job-detail?id=${encodeURIComponent(job.id)}` });
}
</script>

<style lang="scss" scoped>
.row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8rpx;
}
.code {
  font-size: 44rpx;
  font-weight: 800;
}
.status {
  font-weight: 700;
  &.running {
    color: $fp-success;
  }
  &.idle {
    color: $fp-muted;
  }
  &.stopped,
  &.offline {
    color: $fp-danger;
  }
  &.maintenance {
    color: $fp-warning;
  }
}
.telemetry {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12rpx;
  margin-top: 20rpx;
  view {
    display: flex;
    flex-direction: column;
    background: $fp-bg;
    border-radius: 12rpx;
    padding: 14rpx;
  }
  .v {
    font-weight: 700;
    font-size: 32rpx;
  }
}
</style>
