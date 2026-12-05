<template>
  <view class="page">
    <AlertBanner />
    <view class="card">
      <text class="title">
        Quét mã máy hoặc mã Job
      </text>
      <text class="muted hint">
        Máy quét cứng (PDA): giữ con trỏ trong ô dưới rồi bấm nút quét. Cũng có thể gõ tay rồi bấm Enter.
      </text>
      <input
        v-model="text"
        class="input"
        data-testid="scan-input"
        placeholder="MCH-001 / JOB-001 / QR JSON"
        confirm-type="search"
        :focus="focused"
        :adjust-position="false"
        @blur="focused = false"
        @confirm="submit(text)"
      >
      <view class="buttons">
        <button
          class="btn primary"
          data-testid="scan-submit"
          :disabled="busy"
          @tap="submit(text)"
        >
          Mở
        </button>
        <!-- #ifdef APP-PLUS -->
        <button
          class="btn ghost"
          data-testid="scan-camera"
          :disabled="busy"
          @tap="camera"
        >
          📷 Camera
        </button>
        <!-- #endif -->
      </view>
      <text
        v-if="message"
        :class="messageOk ? 'muted' : 'error-text'"
        data-testid="scan-message"
      >
        {{ message }}
      </text>
    </view>

    <view
      v-if="IS_DEMO"
      class="section-title"
    >
      Thử nhanh (demo)
    </view>
    <view
      v-if="IS_DEMO"
      class="samples"
    >
      <view
        v-for="s in SAMPLES"
        :key="s.label"
        class="sample"
        :data-testid="`sample-${s.label}`"
        @tap="submit(s.value)"
      >
        {{ s.label }}
      </view>
    </view>

    <view
      v-if="history.length"
      class="section-title"
    >
      Vừa quét
    </view>
    <view
      v-for="h in history"
      :key="h.at"
      class="card history"
    >
      <text class="mono">
        {{ h.raw }}
      </text>
      <text :class="h.ok ? 'ok' : 'error-text'">
        {{ h.result }}
      </text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { onHide, onShow } from '@dcloudio/uni-app';
import { ref } from 'vue';
import AlertBanner from '@/components/AlertBanner.vue';
import { IS_DEMO } from '@/config';
import { parseScan } from '@/features/scanner/parse';
import { resolveScan, targetUrl } from '@/features/scanner/resolve';
import { ScanGate } from '@/features/scanner/scan-gate';
import { api } from '@/services/client';
import { describeError } from '@/services/errors';
import { useJobsStore } from '@/stores/jobs';
import { requireSession } from '@/stores/session';

const SAMPLES = [
  { label: 'JOB-001', value: 'JOB-001' },
  { label: 'MCH-002', value: 'MCH-002' },
  { label: 'QR máy', value: '{"type":"MACHINE","machineCode":"MCH-003"}' },
  { label: 'Mã sai', value: 'ABC-123' },
];

const jobs = useJobsStore();
const gate = new ScanGate(2000);
const text = ref('');
const focused = ref(false);
const busy = ref(false);
const message = ref('');
const messageOk = ref(true);
const history = ref<{ at: number; raw: string; result: string; ok: boolean }[]>([]);

onShow(() => {
  if (!requireSession()) return;
  // Giữ focus để máy quét kiểu keyboard wedge "gõ" thẳng vào ô.
  focused.value = true;
});
onHide(() => {
  focused.value = false;
});

function record(raw: string, result: string, ok: boolean): void {
  message.value = result;
  messageOk.value = ok;
  history.value = [{ at: Date.now(), raw: raw.length > 40 ? `${raw.slice(0, 40)}…` : raw, result, ok }, ...history.value].slice(0, 5);
}

async function submit(raw: string): Promise<void> {
  const parsed = parseScan(raw);
  const key = parsed.kind === 'INVALID' ? raw.trim() : `${parsed.kind}:${parsed.code}`;
  if (!gate.tryAccept(key, Date.now())) return; // quét trùng / đang xử lý
  busy.value = true;
  try {
    if (parsed.kind === 'INVALID') {
      record(raw, parsed.reason, false);
      return;
    }
    const target = await resolveScan(parsed, api, (code) => jobs.findByCode(code));
    record(raw, `Mở ${parsed.kind === 'JOB' ? 'Job' : 'máy'} ${parsed.code}`, true);
    text.value = '';
    uni.navigateTo({ url: targetUrl(target) });
  } catch (e) {
    record(raw, describeError(e), false);
  } finally {
    busy.value = false;
    gate.done();
    focused.value = true;
  }
}

// #ifdef APP-PLUS
function camera(): void {
  uni.scanCode({
    onlyFromCamera: true,
    scanType: ['qrCode', 'barCode'],
    success: (res) => void submit(res.result),
    fail: (err) => {
      // Người dùng bấm huỷ cũng vào fail → chỉ báo khi là lỗi quyền camera.
      if (/auth|permission/i.test(String(err.errMsg))) record('camera', 'Chưa cấp quyền camera cho app', false);
    },
  });
}
// #endif
</script>

<style lang="scss" scoped>
.title {
  display: block;
  font-size: 34rpx;
  font-weight: 700;
}
.hint {
  display: block;
  font-size: 26rpx;
  margin: 8rpx 0 20rpx;
}
.buttons {
  display: flex;
  gap: 16rpx;
  margin: 20rpx 0 12rpx;
  .btn {
    flex: 1;
  }
}
.samples {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16rpx;
}
.sample {
  min-height: 96rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #fff;
  border-radius: 16rpx;
  border: 2rpx dashed $fp-border;
  font-weight: 600;
}
.history {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  padding: 20rpx 28rpx;
}
.mono {
  font-family: ui-monospace, Menlo, monospace;
  font-size: 26rpx;
}
.ok {
  color: $fp-success;
}
</style>
