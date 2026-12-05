<template>
  <view class="page">
    <AlertBanner />
    <view
      v-if="!job && loading"
      class="empty"
    >
      Đang tải…
    </view>
    <view
      v-else-if="!job"
      class="empty error-text"
    >
      {{ error || 'Không tìm thấy Job' }}
    </view>
    <template v-else>
      <SyncBar />
      <view class="card head">
        <view class="row">
          <text
            class="code"
            data-testid="job-code"
          >
            {{ job.code }}
          </text>
          <JobStatusBadge :status="job.status" />
        </view>
        <text class="muted">
          Sản phẩm {{ job.productCode }}
        </text>
        <view class="bar">
          <view
            class="fill"
            :style="{ width: `${pct}%` }"
          />
        </view>
        <view class="row">
          <text class="qty">
            {{ job.actualQuantity }} / {{ job.plannedQuantity }}
          </text>
          <text class="muted">
            {{ pct }}%
          </text>
        </view>
        <view
          v-if="job.status === 'PAUSED' && job.pauseReasonCode"
          class="pause-reason"
          data-testid="pause-reason"
        >
          ❚❚ Đang dừng: {{ reasonLabel(job.pauseReasonCode) }}
        </view>
      </view>

      <view class="actions">
        <button
          v-for="a in actions"
          :key="a"
          class="btn"
          :class="ACTION_TONE[a]"
          :data-testid="`action-${a}`"
          :loading="busy === a"
          :disabled="busy !== null"
          @tap="onAction(a)"
        >
          {{ ACTION_LABEL[a] }}
        </button>
        <view
          v-if="actions.length === 0"
          class="muted done"
        >
          Job đã hoàn thành, không còn thao tác.
        </view>
      </view>

      <view class="section-title">
        Thông tin
      </view>
      <view class="card info">
        <view
          class="kv"
          @tap="openMachine"
        >
          <text class="muted">
            Máy
          </text><text class="link">
            {{ job.machineId }} ›
          </text>
        </view>
        <view class="kv">
          <text class="muted">
            Bắt đầu
          </text><text>{{ fmt(job.startTime) }}</text>
        </view>
        <view class="kv">
          <text class="muted">
            Kết thúc
          </text><text>{{ fmt(job.endTime) }}</text>
        </view>
        <view class="kv">
          <text class="muted">
            Cập nhật
          </text><text>{{ fmt(job.updatedAt) }}</text>
        </view>
      </view>
    </template>

    <BottomSheet
      :open="sheet === 'PAUSE'"
      title="Lý do tạm dừng"
      @close="sheet = null"
    >
      <view class="chips">
        <view
          v-for="r in jobs.reasons"
          :key="r.code"
          class="reason"
          hover-class="reason-pressed"
          :data-testid="`reason-${r.code}`"
          @tap="pause(r.code)"
        >
          {{ r.label }}
        </view>
      </view>
      <view
        v-if="jobs.reasons.length === 0"
        class="muted"
      >
        Đang tải danh sách lý do…
      </view>
    </BottomSheet>

    <BottomSheet
      :open="sheet === 'STOP'"
      title="Kết thúc Job?"
      @close="sheet = null"
    >
      <text class="muted">
        Số lượng thực tế (để trống nếu giữ nguyên)
      </text>
      <input
        v-model="stopQty"
        class="input qty-input"
        type="number"
        data-testid="stop-quantity"
        :placeholder="String(job?.actualQuantity ?? '')"
      >
      <text
        v-if="stopError"
        class="error-text stop-error"
        data-testid="stop-error"
      >
        {{ stopError }}
      </text>
      <view class="sheet-actions">
        <button
          class="btn ghost"
          @tap="sheet = null"
        >
          Huỷ
        </button>
        <button
          class="btn danger"
          data-testid="stop-confirm"
          @tap="stop"
        >
          Kết thúc
        </button>
      </view>
    </BottomSheet>
  </view>
</template>

<script setup lang="ts">
import type { Job, JobAction } from '@factory-pulse/contracts';
import { onLoad, onPullDownRefresh, onShow } from '@dcloudio/uni-app';
import { computed, ref } from 'vue';
import AlertBanner from '@/components/AlertBanner.vue';
import BottomSheet from '@/components/BottomSheet.vue';
import JobStatusBadge from '@/components/JobStatusBadge.vue';
import SyncBar from '@/components/SyncBar.vue';
import { ACTION_LABEL, availableActions, progressPercent } from '@/features/jobs/job-actions';
import { describeError } from '@/services/errors';
import { useJobsStore } from '@/stores/jobs';
import { useSyncStore } from '@/stores/sync';
import { requireSession } from '@/stores/session';
import { formatDateTime } from '@/utils/format';

const ACTION_TONE: Record<JobAction, string> = { START: 'success', PAUSE: 'warning', RESUME: 'primary', STOP: 'danger' };

const jobs = useJobsStore();
const sync = useSyncStore();
const jobId = ref('');
const loading = ref(false);
const error = ref('');
const busy = ref<JobAction | null>(null);
const sheet = ref<'PAUSE' | 'STOP' | null>(null);
const stopQty = ref('');
const stopError = ref('');

const job = computed<Job | undefined>(() => jobs.items.find((j) => j.id === jobId.value));
const actions = computed(() => (job.value ? availableActions(job.value.status) : []));
const pct = computed(() => (job.value ? progressPercent(job.value) : 0));
const fmt = (v: string | null) => (v ? formatDateTime(v) : '—');
const reasonLabel = (code: string) => jobs.reasons.find((r) => r.code === code)?.label ?? code;

onLoad((query) => {
  jobId.value = decodeURIComponent(String(query?.id ?? ''));
});

async function load(): Promise<void> {
  if (!jobId.value) return;
  loading.value = true;
  error.value = '';
  try {
    await Promise.all([jobs.fetchOne(jobId.value), jobs.loadReasons()]);
  } catch (e) {
    error.value = describeError(e);
  } finally {
    loading.value = false;
  }
}

onShow(() => {
  if (requireSession()) void load();
});

onPullDownRefresh(async () => {
  await load();
  uni.stopPullDownRefresh();
});

function onAction(action: JobAction): void {
  if (action === 'PAUSE') {
    void jobs.loadReasons().catch(() => undefined);
    sheet.value = 'PAUSE';
  } else if (action === 'STOP') {
    stopQty.value = '';
    stopError.value = '';
    sheet.value = 'STOP';
  } else void run(action);
}

function pause(reasonCode: string): void {
  sheet.value = null;
  void run('PAUSE', { reasonCode });
}

function stop(): void {
  const raw = String(stopQty.value).trim();
  const qty = Number(raw);
  // Nhập sai thì báo ngay, không âm thầm kết thúc với số lượng cũ.
  if (raw !== '' && (!Number.isInteger(qty) || qty < 0)) {
    stopError.value = 'Số lượng phải là số nguyên không âm';
    return;
  }
  sheet.value = null;
  void run('STOP', raw === '' ? {} : { actualQuantity: qty });
}

async function run(action: JobAction, extra: { reasonCode?: string; actualQuantity?: number } = {}): Promise<void> {
  if (!job.value || busy.value) return;
  busy.value = action;
  try {
    // Ghi vào outbox trên máy (không chờ server) → offline vẫn bấm được; đồng bộ chạy nền.
    await jobs.perform(job.value, action, extra);
    uni.showToast({ title: sync.online ? `${ACTION_LABEL[action]}: đã ghi` : `${ACTION_LABEL[action]}: lưu offline`, icon: 'success' });
    // #ifdef APP-PLUS
    uni.vibrateShort({});
    // #endif
  } catch (e) {
    // Bị chặn ở bước validate local (sai trạng thái, máy đang chạy Job khác...).
    // Kết quả từ server (CONFLICT) không về đây mà hiện ở thanh đồng bộ / màn Đồng bộ.
    uni.showModal({ title: 'Không thực hiện được', content: describeError(e), showCancel: false });
  } finally {
    busy.value = null;
  }
}

function openMachine(): void {
  if (job.value) uni.navigateTo({ url: `/pages/machine/machine?id=${encodeURIComponent(job.value.machineId)}` });
}
</script>

<style lang="scss" scoped>
.head {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}
.row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.code {
  font-size: 44rpx;
  font-weight: 800;
}
.qty {
  font-size: 34rpx;
  font-weight: 700;
}
.bar {
  height: 16rpx;
  background: $fp-bg;
  border-radius: 8rpx;
  overflow: hidden;
}
.fill {
  height: 100%;
  background: $fp-blue;
}
.pause-reason {
  background: rgba(168, 91, 0, 0.1);
  color: $fp-warning;
  border-radius: 12rpx;
  padding: 16rpx;
  font-weight: 600;
}
.actions {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  margin: 8rpx 0;
}
.done {
  text-align: center;
  padding: 24rpx;
}
.info .kv {
  display: flex;
  justify-content: space-between;
  min-height: 72rpx;
  align-items: center;
  border-bottom: 2rpx solid $fp-bg;
  &:last-child {
    border-bottom: none;
  }
}
.link {
  color: $fp-blue;
  font-weight: 600;
}
.chips {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16rpx;
}
.reason {
  min-height: $fp-touch;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 8rpx 12rpx;
  border-radius: 16rpx;
  border: 2rpx solid $fp-warning;
  color: $fp-warning;
  font-weight: 600;
  font-size: 30rpx;
}
.reason-pressed {
  background: rgba(168, 91, 0, 0.12);
}
.qty-input {
  margin: 16rpx 0 24rpx;
}
.stop-error {
  display: block;
  margin: -12rpx 0 20rpx;
}
.sheet-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16rpx;
}
</style>
