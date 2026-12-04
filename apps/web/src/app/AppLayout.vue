<script setup lang="ts">
import { ArrowDown, Expand, Fold, SwitchButton } from '@element-plus/icons-vue';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAndonBadge } from '@/features/andon/useAndonBadge';
import MotionToggle from '@/background/MotionToggle.vue';
import ConnectionIndicator from '@/components/ConnectionIndicator.vue';
import { useIsPhone } from '@/composables/useMediaQuery';
import { appRoutes } from '@/router';
import { ROLE_LABELS } from '@/router/access';
import { useAuthStore } from '@/stores/auth';
import { readJson, writeJson } from '@/utils/storage';
import { buildMenu } from './menu';

const auth = useAuthStore();
const isDemo = import.meta.env.MODE === 'demo';
const route = useRoute();
const router = useRouter();

const menu = computed(() => buildMenu(appRoutes, auth.roles));
const menuBadges = useAndonBadge();
// /machines/MCH-001 vẫn sáng mục "Máy móc".
const activeMenu = computed(() => menu.value.find((m) => route.path === m.path || route.path.startsWith(`${m.path}/`))?.path ?? '');

const COLLAPSE_KEY = 'fp.sidebarCollapsed';
const narrowQuery = window.matchMedia('(max-width: 900px)');
const collapsed = ref(narrowQuery.matches || readJson<boolean>(COLLAPSE_KEY) === true);
function toggle() {
  collapsed.value = !collapsed.value;
  if (!narrowQuery.matches) writeJson(COLLAPSE_KEY, collapsed.value);
}
const onNarrowChange = (e: MediaQueryListEvent) => {
  collapsed.value = e.matches || readJson<boolean>(COLLAPSE_KEY) === true;
};
onMounted(() => narrowQuery.addEventListener('change', onNarrowChange));

// Điện thoại: sidebar không chiếm chỗ; mở ra thì phủ lên nội dung và tự đóng khi chuyển trang.
const isPhone = useIsPhone();
const overlayOpen = computed(() => isPhone.value && !collapsed.value);
watch(
  () => route.fullPath,
  () => {
    if (isPhone.value) collapsed.value = true;
  },
);
// Xoay máy / đổi cỡ cửa sổ qua mốc điện thoại: đóng overlay và lấy lại trạng thái theo màn hình mới,
// tránh sidebar 216px còn mở ở chế độ không overlay.
watch(isPhone, (phone) => {
  collapsed.value = phone || narrowQuery.matches || readJson<boolean>(COLLAPSE_KEY) === true;
});
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && overlayOpen.value) collapsed.value = true;
}
onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
onBeforeUnmount(() => narrowQuery.removeEventListener('change', onNarrowChange));

const roleTagType = computed(() => (auth.primaryRole === 'OPERATOR' ? 'success' : auth.primaryRole === 'ADMIN' ? 'danger' : 'warning'));

const loggingOut = ref(false);
async function logout() {
  loggingOut.value = true;
  await auth.logout();
  loggingOut.value = false;
  await router.replace('/login');
}
</script>

<template>
  <el-container class="shell">
    <el-header
      class="app-header"
      height="56px"
    >
      <div class="brand">
        <button
          class="icon-btn"
          type="button"
          :aria-label="collapsed ? 'Mở rộng menu' : 'Thu gọn menu'"
          @click="toggle"
        >
          <el-icon :size="18">
            <Expand v-if="collapsed" /><Fold v-else />
          </el-icon>
        </button>
        <router-link
          to="/"
          class="logo"
        >
          <svg
            viewBox="0 0 32 32"
            width="26"
            height="26"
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
        </router-link>
        <el-tooltip
          v-if="isDemo"
          content="Bản demo: dữ liệu giả lập chạy trong trình duyệt, tải lại trang sẽ reset"
          placement="bottom"
        >
          <span class="demo-tag">Demo</span>
        </el-tooltip>
      </div>

      <!-- margin-left: auto đẩy indicator sát về phía menu user -->
      <ConnectionIndicator class="conn-slot" />
      <div class="motion-slot">
        <MotionToggle />
      </div>
      <el-dropdown
        trigger="click"
        @command="(c: string) => c === 'logout' && logout()"
      >
        <button
          class="user"
          type="button"
        >
          <span class="avatar">{{ auth.user?.displayName.charAt(0) ?? '?' }}</span>
          <span class="user-text">
            <span class="name">{{ auth.user?.displayName }}</span>
            <span class="username">@{{ auth.user?.username }}</span>
          </span>
          <el-tag
            v-if="auth.primaryRole"
            :type="roleTagType"
            size="small"
            effect="dark"
            disable-transitions
            round
          >
            {{ ROLE_LABELS[auth.primaryRole] }}
          </el-tag>
          <el-icon class="caret">
            <ArrowDown />
          </el-icon>
        </button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item
              command="logout"
              :icon="SwitchButton"
              :disabled="loggingOut"
            >
              Đăng xuất
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </el-header>

    <el-container class="body">
      <div
        v-if="overlayOpen"
        class="backdrop"
        data-testid="menu-backdrop"
        @click="collapsed = true"
      />
      <el-aside
        :width="isPhone ? (collapsed ? '0px' : '216px') : collapsed ? '64px' : '216px'"
        class="aside"
        :class="{ 'aside-overlay': isPhone, 'aside-hidden': isPhone && collapsed }"
        :inert="isPhone && collapsed"
      >
        <el-menu
          :default-active="activeMenu"
          :collapse="collapsed && !isPhone"
          :collapse-transition="false"
          router
          class="menu"
        >
          <el-menu-item
            v-for="item in menu"
            :key="item.path"
            :index="item.path"
          >
            <el-icon><component :is="item.icon" /></el-icon>
            <span
              v-if="collapsed && !isPhone && menuBadges[item.path]"
              class="menu-dot"
              :aria-label="`${menuBadges[item.path]} mục cần xử lý`"
            />
            <template #title>
              {{ item.label }}
              <span
                v-if="menuBadges[item.path]"
                class="menu-badge num"
                :data-testid="`menu-badge-${item.path.slice(1)}`"
              >{{ menuBadges[item.path] }}</span>
            </template>
          </el-menu-item>
        </el-menu>
      </el-aside>
      <el-main class="main">
        <router-view />
      </el-main>
    </el-container>
  </el-container>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;

.shell {
  height: 100%;
  flex-direction: column;
}

.app-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px 0 10px;
  @include glass-dark;
  position: relative;
  z-index: 2;
  color: #fff;
  border-bottom: 2px solid $accent;
}

.brand {
  display: flex;
  align-items: center;
  gap: 8px;
}

.icon-btn {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: $sidebar-text;
  cursor: pointer;

  &:hover {
    background: $sidebar-bg-hover;
    color: #fff;
  }
}

.logo {
  display: flex;
  align-items: center;
  gap: 10px;
  color: #fff;
  text-decoration: none;
  font-weight: 700;
  font-size: 17px;
  letter-spacing: -0.01em;
}

.demo-tag {
  padding: 1px 7px;
  border: 1px solid $accent;
  border-radius: 4px;
  color: $accent;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  cursor: default;

  // Màn hình điện thoại hẹp: nhường chỗ cho menu user (trang login vẫn báo đây là bản demo).
  @media (max-width: 480px) {
    display: none;
  }
}

.conn-slot {
  margin-left: auto;
  margin-right: 4px;
}

.motion-slot {
  margin-right: 8px;
}

.user {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #fff;
  cursor: pointer;
  font: inherit;

  &:hover {
    background: $sidebar-bg-hover;
  }
}

.avatar {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #2c3e55;
  color: $accent;
  font-weight: 700;
}

.user :deep(.el-tag) {
  flex-shrink: 0;
}

.user-text {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  line-height: 1.2;

  .name {
    font-weight: 600;
  }

  .username {
    font-size: 12px;
    color: $sidebar-text;
  }

  @media (max-width: 640px) {
    display: none;
  }
}

@media (max-width: 640px) {
  .app-header {
    padding: 0 8px 0 4px;
  }

  .conn-slot,
  .motion-slot {
    margin-right: 2px;
  }

  .user {
    gap: 6px;
    padding: 4px;
  }

  .caret {
    display: none;
  }
}

.body {
  position: relative;
  min-height: 0;
}

.backdrop {
  position: absolute;
  inset: 0;
  z-index: 19;
  background: rgba(15, 23, 34, 0.4);
}

.aside-overlay {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  z-index: 20;
  box-shadow: 4px 0 16px rgba(15, 23, 34, 0.12);

  // Ẩn hẳn khỏi Tab và screen reader (kèm `inert`), không chỉ thu về width 0.
  &.aside-hidden {
    visibility: hidden;
    border-right: 0;
    box-shadow: none;
  }
}

.aside {
  @include glass-surface(0.6);
  border-width: 0 1px 0 0;
  border-radius: 0;
  transition: width 0.15s ease;
  overflow-x: hidden;
}

// Sidebar phủ lên nội dung trên điện thoại: đặc hơn để chữ menu không lẫn với trang bên dưới.
.aside.aside-overlay {
  background-color: rgb(255 255 255 / 92%);
}

.menu {
  --el-menu-bg-color: transparent;
  border-right: 0;
  padding-top: 8px;

  :deep(.el-menu-item) {
    height: 44px;
    margin: 2px 8px;
    border-radius: 10px;
    font-weight: 500;
  }

  &.el-menu--collapse :deep(.el-menu-item) {
    margin: 2px 6px;
    padding: 0 !important;
    justify-content: center;
  }

  :deep(.menu-badge) {
    margin-left: auto;
    min-width: 22px;
    padding: 0 7px;
    border-radius: 999px;
    background: #d93025;
    color: #fff;
    font-size: 12px;
    font-weight: 700;
    line-height: 20px;
    text-align: center;
  }

  :deep(.menu-dot) {
    position: absolute;
    top: 10px;
    right: 14px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #d93025;
  }

  :deep(.el-menu-item:hover) {
    background: rgb(255 255 255 / 55%);
  }

  // Mục đang chọn: một "giọt kính" sáng hơn nền sidebar, có highlight mép trên.
  :deep(.el-menu-item.is-active) {
    background: rgb(255 255 255 / 82%);
    box-shadow:
      inset 0 1px 0 #fff,
      0 2px 8px -2px rgb(16 24 40 / 14%);
    font-weight: 650;
  }
}

.main {
  padding: 0;
  overflow: auto;
}
</style>
