import 'element-plus/dist/index.css';
import './styles/main.scss';

import ElementPlus from 'element-plus';
import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './app/App.vue';
import { installRealtime, setSocketFactory } from './realtime';
import { router } from './router';
import { bindAuth, http } from './services/http';
import { useAuthStore } from './stores/auth';

// Bản demo (`vite build --mode demo`): mock backend chạy ngay trong tab, không cần server.
// MODE là hằng lúc build → build thường loại bỏ cả nhánh này lẫn chunk `./demo`.
if (import.meta.env.MODE === 'demo') {
  const { createDemoSocket } = await import('./demo');
  setSocketFactory(createDemoSocket);
}

const app = createApp(App);
const pinia = createPinia();
app.use(pinia);
app.use(router);
app.use(ElementPlus);

const auth = useAuthStore(pinia);
bindAuth({
  getAccessToken: () => auth.accessToken,
  getRefreshToken: () => auth.refreshToken,
  saveTokens: (pair) => auth.setTokens(pair),
  onSessionExpired: () => {
    // Nhiều request có thể cùng báo hết phiên → chỉ xử lý lần đầu.
    if (!auth.isAuthenticated) return;
    auth.clear();
    const current = router.currentRoute.value;
    if (current.meta.public) return;
    void router.replace({ path: '/login', query: { redirect: current.fullPath, expired: '1' } });
  },
});

// Một WebSocket cho cả app: mở khi đăng nhập, đóng khi đăng xuất/hết phiên.
// Server đóng 4402 (token hết hạn) → refresh token qua http client (single-flight), rồi reconnect với token mới.
installRealtime({
  getAccessToken: () => auth.accessToken,
  refresh: () => http.refreshAccessToken(),
  isAuthenticated: () => auth.isAuthenticated,
});

app.mount('#app');
