// ESLint flat config cho toàn repo (copy từ ai-learning-lab, thêm Vue).
// Chỉ lint code nguồn, không type-check (type-check chạy bằng `pnpm typecheck`).
import js from '@eslint/js';
import globals from 'globals';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import pluginVue from 'eslint-plugin-vue';

export default defineConfig(
  {
    ignores: ['**/node_modules/**', '**/dist/**', '**/build/**', '**/coverage/**', '**/unpackage/**', 'backend/**'],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  pluginVue.configs['flat/recommended'],
  {
    files: ['**/*.{js,mjs,cjs,ts,tsx,vue}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.node, ...globals.browser },
    },
  },
  {
    // .vue dùng vue-eslint-parser ở ngoài, typescript-eslint parser cho phần <script lang="ts">.
    files: ['**/*.vue'],
    languageOptions: {
      parserOptions: { parser: tseslint.parser },
    },
  },
  {
    // Global runtime của UniApp (App/H5): `uni.*` API và `plus.*` (chỉ trên App).
    files: ['apps/mobile/**/*.{ts,vue}'],
    languageOptions: {
      globals: { uni: 'readonly', plus: 'readonly', UniApp: 'readonly' },
    },
  },
  {
    // UniApp bắt buộc trang nằm ở `pages/<tên>/<tên>.vue` (pages.json), tên một từ là quy ước của framework.
    files: ['apps/mobile/src/pages/**/*.vue'],
    rules: { 'vue/multi-word-component-names': 'off' },
  },
);
