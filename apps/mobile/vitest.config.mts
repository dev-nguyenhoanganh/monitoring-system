import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

// Test chỉ chạy logic TS thuần (không cần plugin UniApp). Code gọi `uni.*` được tách khỏi phần test.
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.spec.ts'],
  },
});
