<script setup lang="ts">
import { MACHINE_STATUSES, type MachineStatus } from '@factory-pulse/contracts';
import { useRouter } from 'vue-router';
import { MACHINE_STATUS_META } from '@/features/machines/status';
import type { MachineState } from '@/stores/machines';
import MachineTile from './MachineTile.vue';

defineProps<{ machines: readonly MachineState[]; counts: Record<MachineStatus, number>; lineNames: Map<string, string> }>();
const router = useRouter();
const open = (id: string) => void router.push({ name: 'machine-detail', params: { id } });
</script>

<template>
  <div>
    <ul class="legend">
      <li
        v-for="s in MACHINE_STATUSES"
        :key="s"
        :style="{ '--c': MACHINE_STATUS_META[s].color }"
      >
        <span class="swatch" />{{ MACHINE_STATUS_META[s].label }} <span class="num muted">{{ counts[s] }}</span>
      </li>
    </ul>
    <div
      v-if="machines.length"
      class="grid"
    >
      <MachineTile
        v-for="m in machines"
        :key="m.id"
        :machine="m"
        :line-name="lineNames.get(m.lineId)"
        @open="open"
      />
    </div>
    <el-empty
      v-else
      description="Không có máy"
      :image-size="60"
    />
  </div>
</template>

<style scoped lang="scss">
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin: 0 0 10px;
  padding: 0;
  list-style: none;
  font-size: 12px;

  li {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
}

.swatch {
  width: 10px;
  height: 10px;
  border-radius: 3px;
  background: var(--c);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(64px, 1fr));
  gap: 6px;
}
</style>
