<script setup lang="ts">
import type { JobStatus } from '@factory-pulse/contracts';
import StatusPill from '@/components/StatusPill.vue';
import { JOB_STATUS_META } from '../job-actions';

withDefaults(defineProps<{ status: JobStatus; size?: 'default' | 'large' }>(), { size: 'default' });
</script>

<template>
  <StatusPill
    :label="JOB_STATUS_META[status].label"
    :color="JOB_STATUS_META[status].color"
    :size="size"
    :title="status"
  />
</template>
