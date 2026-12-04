<script setup lang="ts">
import type { Role } from '@factory-pulse/contracts';
import { Lock, User } from '@element-plus/icons-vue';
import type { FormInstance, FormRules } from 'element-plus';
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import MotionToggle from '@/background/MotionToggle.vue';
import { homePathFor, ROLE_LABELS, safeRedirect } from '@/router/access';
import { toAppError } from '@/services/errors';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore();
const isDemo = import.meta.env.MODE === 'demo';
const route = useRoute();
const router = useRouter();

const DEMO_ACCOUNTS: Array<{ username: string; role: Role; hint: string }> = [
  { username: 'admin', role: 'ADMIN', hint: 'Toàn quyền' },
  { username: 'supervisor', role: 'SUPERVISOR', hint: 'Dashboard, 50 máy, Andon' },
  { username: 'operator', role: 'OPERATOR', hint: '10 máy được phân công' },
];

const formRef = ref<FormInstance>();
const form = reactive({ username: '', password: '' });
const rules: FormRules<typeof form> = {
  username: [{ required: true, message: 'Nhập username', trigger: 'blur' }],
  password: [{ required: true, message: 'Nhập password', trigger: 'blur' }],
};
const submitting = ref(false);
const errorMessage = ref('');
const sessionExpired = route.query.expired === '1';

function fill(username: string) {
  form.username = username;
  form.password = 'password';
  errorMessage.value = '';
  formRef.value?.clearValidate();
}

async function submit() {
  if (!formRef.value || submitting.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;
  submitting.value = true;
  errorMessage.value = '';
  try {
    const user = await auth.login(form.username.trim(), form.password);
    await router.replace(safeRedirect(route.query.redirect, homePathFor(user.roles)));
  } catch (err) {
    const e = toAppError(err);
    errorMessage.value = e.status === 401 ? 'Sai username hoặc password.' : e.message;
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div class="login">
    <section class="hero">
      <div class="hero-inner">
        <div class="logo">
          <svg
            viewBox="0 0 32 32"
            width="40"
            height="40"
            aria-hidden="true"
          >
            <rect
              width="32"
              height="32"
              rx="6"
              fill="#223246"
            />
            <path
              d="M4 18h6l3-8 5 14 3-6h7"
              fill="none"
              stroke="#f5a524"
              stroke-width="2.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <span>FactoryPulse</span>
        </div>
        <h1>Giám sát sản xuất<br>theo thời gian thực</h1>
        <p>Trạng thái máy, telemetry, Job và cảnh báo Andon cho toàn nhà máy trên một màn hình.</p>
        <svg
          class="pulse"
          viewBox="0 0 400 60"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M0 34 H120 L140 34 L152 12 L168 54 L184 22 L196 34 H400" />
        </svg>
      </div>
    </section>

    <section class="form-side">
      <div class="motion-slot">
        <MotionToggle variant="light" />
      </div>
      <div class="card">
        <h2>Đăng nhập</h2>
        <p class="muted sub">
          Dùng tài khoản được cấp để truy cập dashboard.
        </p>

        <el-alert
          v-if="isDemo"
          type="info"
          :closable="false"
          show-icon
          title="Bản demo"
          description="Dữ liệu giả lập chạy ngay trong trình duyệt, tải lại trang sẽ reset. Chọn một tài khoản demo bên dưới để đăng nhập."
          class="alert"
        />
        <el-alert
          v-if="sessionExpired && !errorMessage"
          type="warning"
          :closable="false"
          show-icon
          title="Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại."
          class="alert"
        />
        <el-alert
          v-if="errorMessage"
          type="error"
          :closable="false"
          show-icon
          :title="errorMessage"
          class="alert"
        />

        <el-form
          ref="formRef"
          :model="form"
          :rules="rules"
          label-position="top"
          size="large"
          @submit.prevent="submit"
        >
          <el-form-item
            label="Username"
            prop="username"
          >
            <el-input
              v-model="form.username"
              :prefix-icon="User"
              autocomplete="username"
              placeholder="vd: supervisor"
              autofocus
            />
          </el-form-item>
          <el-form-item
            label="Password"
            prop="password"
          >
            <el-input
              v-model="form.password"
              :prefix-icon="Lock"
              type="password"
              show-password
              autocomplete="current-password"
              placeholder="••••••••"
            />
          </el-form-item>
          <el-button
            type="primary"
            native-type="submit"
            :loading="submitting"
            class="submit"
          >
            Đăng nhập
          </el-button>
        </el-form>

        <div class="demo">
          <div class="demo-title">
            Tài khoản demo <span class="muted">(password: <code>password</code>)</span>
          </div>
          <div class="demo-list">
            <button
              v-for="a in DEMO_ACCOUNTS"
              :key="a.username"
              type="button"
              class="demo-item"
              :data-testid="`demo-${a.username}`"
              @click="fill(a.username)"
            >
              <span class="demo-user">{{ a.username }}</span>
              <span class="demo-role">{{ ROLE_LABELS[a.role] }}</span>
              <span class="demo-hint">{{ a.hint }}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;

.login {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
  min-height: 100%;

  @media (max-width: 900px) {
    grid-template-columns: 1fr;
  }
}

.hero {
  position: relative;
  display: flex;
  align-items: center;
  padding: 48px;
  @include glass-dark(0.74);
  // Lưới kỹ thuật mờ phủ trên lớp kính tối.
  background-image:
    linear-gradient(rgb(255 255 255 / 4%) 1px, transparent 1px),
    linear-gradient(90deg, rgb(255 255 255 / 4%) 1px, transparent 1px),
    linear-gradient(180deg, rgb(255 255 255 / 6%) 0%, rgb(255 255 255 / 0%) 60%);
  background-size:
    28px 28px,
    28px 28px,
    auto;
  color: #fff;
  border-right: 3px solid $accent;

  @media (max-width: 900px) {
    padding: 24px;
    border-right: 0;
    border-bottom: 3px solid $accent;

    h1,
    p,
    .pulse {
      display: none;
    }
  }
}

.hero-inner {
  max-width: 440px;
}

.logo {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 22px;
  font-weight: 700;
}

h1 {
  margin: 48px 0 16px;
  font-size: 34px;
  line-height: 1.2;
  letter-spacing: -0.02em;
}

.hero p {
  color: $sidebar-text;
  font-size: 15px;
  line-height: 1.6;
}

.pulse {
  width: 100%;
  height: 60px;
  margin-top: 32px;

  path {
    fill: none;
    stroke: $accent;
    stroke-width: 2.5;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
}

.form-side {
  position: relative;
  display: grid;
  place-items: center;
  padding: 32px 16px;
}

.motion-slot {
  position: absolute;
  top: 16px;
  right: 16px;
}

.card {
  @include glass-surface(0.72);
  width: 100%;
  max-width: 440px;
  padding: 32px 28px;
  border-radius: $radius + 8px;

  @media (max-width: 480px) {
    padding: 24px 18px;
  }

  h2 {
    margin: 0;
    font-size: 24px;
  }
}

.sub {
  margin: 6px 0 24px;
}

.alert {
  margin-bottom: 16px;
}

.submit {
  width: 100%;
  margin-top: 8px;
}

.demo {
  margin-top: 32px;
  padding-top: 20px;
  border-top: 1px dashed rgb(28 39 51 / 16%);
}

.demo-title {
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 10px;

  code {
    font-family: inherit;
    color: $text;
    background: #e9edf2;
    padding: 1px 5px;
    border-radius: 4px;
  }
}

.demo-list {
  display: grid;
  gap: 8px;
}

.demo-item {
  display: grid;
  grid-template-columns: 96px 88px 1fr;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid $glass-edge;
  border-radius: 10px;
  background: rgb(255 255 255 / 50%);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 85%);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.15s,
    background 0.15s,
    transform 0.15s;

  &:hover {
    border-color: var(--el-color-primary-light-3);
    background: rgb(255 255 255 / 85%);
    transform: translateY(-1px);
  }

  &:active {
    transform: translateY(0) scale(0.99);
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;

    &:hover,
    &:active {
      transform: none;
    }
  }
}

.demo-user {
  font-weight: 650;
}

.demo-role {
  font-size: 12px;
  color: var(--el-color-primary);
  font-weight: 600;
}

.demo-hint {
  font-size: 12px;
  color: $text-muted;
}
</style>
