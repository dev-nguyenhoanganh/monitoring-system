import { fileURLToPath, URL } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const target = env.VITE_MOCK_TARGET || 'http://localhost:4000';

  return {
    // Host dưới sub-path (GitHub Pages: https://<user>.github.io/<repo>/) → VITE_BASE=/<repo>/.
    base: env.VITE_BASE || '/',
    plugins: [vue()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      port: 5173,
      proxy: {
        '/api': { target, changeOrigin: true },
        '/ws': { target, ws: true, changeOrigin: true },
      },
    },
    build: {
      // Element Plus được import toàn bộ cho đơn giản → chunk vendor lớn là bình thường.
      chunkSizeWarningLimit: 1500,
    },
  };
});
