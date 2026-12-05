<template>
  <view class="page">
    <AlertBanner />
    <SyncBar :from-cache="jobs.fromCache" />
    <view class="filters">
      <view
        v-for="f in JOB_FILTERS"
        :key="f.value"
        class="chip"
        :class="{ active: filter === f.value }"
        :data-testid="`filter-${f.value}`"
        @tap="filter = f.value"
      >
        {{ f.label }} <text class="count">
          {{ counts[f.value] }}
        </text>
      </view>
    </view>

    <text
      v-if="error"
      class="error-text"
    >
      {{ error }}
    </text>
    <view
      v-if="jobs.loading && jobs.items.length === 0"
      class="empty"
    >
      Đang tải…
    </view>
    <view
      v-else-if="visible.length === 0"
      class="empty"
    >
      Không có Job nào ở mục này
    </view>
    <JobCard
      v-for="job in visible"
      :key="job.id"
      :job="job"
      @open="open"
    />
  </view>
</template>

<script setup lang="ts">
import type { Job } from '@factory-pulse/contracts';
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app';
import { computed, ref } from 'vue';
import AlertBanner from '@/components/AlertBanner.vue';
import JobCard from '@/components/JobCard.vue';
import SyncBar from '@/components/SyncBar.vue';
import { JOB_FILTERS, matchesFilter, sortJobs, type JobFilter } from '@/features/jobs/job-actions';
import { describeError } from '@/services/errors';
import { useJobsStore } from '@/stores/jobs';
import { requireSession } from '@/stores/session';

const jobs = useJobsStore();
const filter = ref<JobFilter>('ACTIVE');
const error = ref('');
// Lần đầu mở: nếu chưa có Job đang làm thì chuyển sang "Chờ làm" để Operator thấy việc cần nhận.
let autoPicked = false;

const visible = computed(() => sortJobs(jobs.items.filter((j) => matchesFilter(j, filter.value))));
const counts = computed(() =>
  Object.fromEntries(JOB_FILTERS.map((f) => [f.value, jobs.items.filter((j) => matchesFilter(j, f.value)).length])) as Record<JobFilter, number>,
);

async function load(): Promise<void> {
  error.value = '';
  try {
    await jobs.fetchMine();
    if (!autoPicked) {
      autoPicked = true;
      if (counts.value.ACTIVE === 0 && counts.value.PENDING > 0) filter.value = 'PENDING';
    }
  } catch (e) {
    error.value = describeError(e);
  }
}

onShow(() => {
  if (requireSession()) void load();
});

onPullDownRefresh(async () => {
  await load();
  uni.stopPullDownRefresh();
});

function open(job: Job): void {
  uni.navigateTo({ url: `/pages/job-detail/job-detail?id=${encodeURIComponent(job.id)}` });
}
</script>

<style lang="scss" scoped>
.filters {
  display: flex;
  gap: 16rpx;
  margin-bottom: 20rpx;
}
.chip {
  flex: 1;
  min-height: 88rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  border-radius: 16rpx;
  background: #fff;
  border: 2rpx solid $fp-border;
  font-weight: 600;
  &.active {
    background: $fp-navy;
    color: #fff;
    border-color: $fp-navy;
  }
}
.count {
  font-size: 24rpx;
  opacity: 0.75;
}
</style>
