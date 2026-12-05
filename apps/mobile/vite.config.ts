import { fileURLToPath, URL } from 'node:url';
import uniPlugin from '@dcloudio/vite-plugin-uni';
import { defineConfig, loadEnv } from 'vite';

// Package không đặt "type": "module" vì CLI của UniApp (`uni`) nạp config theo kiểu CJS;
// interop default export khác nhau giữa hai cách nạp nên lấy `.default` nếu có.
const uni = ((uniPlugin as unknown as { default?: typeof uniPlugin }).default ?? uniPlugin) as typeof uniPlugin;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const target = env.VITE_MOCK_TARGET || 'http://localhost:4000';
  return {
    // GitHub Pages: app nằm dưới /<repo>/mobile/ → VITE_BASE khi build demo.
    base: env.VITE_BASE || '/',
    plugins: [uni()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      port: 5175,
      proxy: {
        '/api': { target, changeOrigin: true },
        '/ws': { target, ws: true, changeOrigin: true },
      },
    },
  };
});
