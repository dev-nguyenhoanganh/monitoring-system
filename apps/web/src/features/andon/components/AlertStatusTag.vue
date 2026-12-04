<script setup lang="ts">
import type { AndonAlertStatus } from '@factory-pulse/contracts';
import StatusPill from '@/components/StatusPill.vue';
import { ANDON_STATUS_META } from '../andon';

withDefaults(defineProps<{ status: AndonAlertStatus; size?: 'default' | 'large' }>(), { size: 'default' });
</script>

<template>
  <StatusPill
    :label="ANDON_STATUS_META[status].label"
    :color="ANDON_STATUS_META[status].color"
    :size="size"
    :title="status"
  />
</template>
