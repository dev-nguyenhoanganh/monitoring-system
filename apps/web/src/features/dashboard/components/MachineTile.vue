<script setup lang="ts">
import { computed } from 'vue';
import { MACHINE_STATUS_META } from '@/features/machines/status';
import type { MachineState } from '@/stores/machines';
import { formatNumber, formatTime } from '@/utils/format';

/**
 * Một ô máy trên lưới. Chỉ đọc field của `machine` (object shallowReactive riêng của máy đó)
 * → telemetry của máy khác không làm ô này re-render.
 */
const props = defineProps<{ machine: MachineState; lineName?: string }>();
defineEmits<{ open: [id: string] }>();

const TEMP_HIGH = 85;
const meta = computed(() => MACHINE_STATUS_META[props.machine.status]);
const temp = computed(() => props.machine.latestTelemetry?.temperature ?? null);
const hot = computed(() => (temp.value ?? 0) >= TEMP_HIGH);
</script>

<template>
  <el-tooltip
    placement="top"
    :show-after="120"
    :hide-after="0"
    popper-class="tile-tip"
  >
    <template #content>
      <div class="tip">
        <strong class="mono">{{ machine.code }}</strong> · {{ machine.name }}
        <div>{{ meta.label }}{{ lineName ? ` · ${lineName}` : '' }}</div>
        <div class="num">
          Nhiệt độ {{ formatNumber(machine.latestTelemetry?.temperature, 1) }} °C · Tốc độ {{ formatNumber(machine.latestTelemetry?.speed) }} sp/h
        </div>
        <div class="num">
          Sản lượng {{ formatNumber(machine.latestTelemetry?.productionCount) }} · Seq {{ machine.sequence }} · {{ formatTime(machine.updatedAt) }}
        </div>
      </div>
    </template>
    <button
      type="button"
      class="tile"
      :class="{ hot }"
      :style="{ '--c': meta.color }"
      :aria-label="`${machine.code} ${meta.label}`"
      @click="$emit('open', machine.id)"
    >
      <span class="code mono">{{ machine.code.replace(/^MCH-/, '') }}</span>
      <span class="temp num">{{ temp === null ? '—' : `${temp.toFixed(0)}°` }}<span
        v-if="hot"
        class="warn"
        title="Nhiệt độ cao"
      >▲</span></span>
    </button>
  </el-tooltip>
</template>

<style scoped lang="scss">
.tile {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: space-between;
  gap: 2px;
  min-height: 52px;
  padding: 6px 8px;
  border: 0;
  border-radius: 6px;
  background: var(--c);
  color: #fff;
  cursor: pointer;
  font: inherit;
  text-align: left;
  transition:
    background-color 0.25s ease,
    transform 0.1s ease;

  &:hover {
    transform: translateY(-1px);
    box-shadow: 0 3px 10px rgb(22 32 44 / 18%);
  }

  &:focus-visible {
    outline: 2px solid #16202c;
    outline-offset: 2px;
  }

  &.hot {
    box-shadow: inset 0 0 0 2px #fff, 0 0 0 2px #d92d20;
  }
}

.code {
  font-size: 13px;
  font-weight: 700;
  line-height: 1;
}

.temp {
  font-size: 12px;
  opacity: 0.92;
}

.warn {
  margin-left: 3px;
  font-size: 10px;
}

.tip {
  line-height: 1.6;
}
</style>
