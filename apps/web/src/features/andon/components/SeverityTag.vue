<script setup lang="ts">
import type { AndonSeverity } from '@factory-pulse/contracts';
import StatusPill from '@/components/StatusPill.vue';
import { SEVERITY_META } from '../andon';

withDefaults(defineProps<{ severity: AndonSeverity; size?: 'default' | 'large' }>(), { size: 'default' });
</script>

<template>
  <StatusPill
    :label="SEVERITY_META[severity].label"
    :color="SEVERITY_META[severity].color"
    :icon="SEVERITY_META[severity].icon"
    :size="size"
    :title="severity"
  />
</template>
