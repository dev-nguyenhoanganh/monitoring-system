import { createSSRApp } from 'vue';
import * as Pinia from 'pinia';
import App from './App.vue';

// UniApp yêu cầu export `createApp` trả về { app } (dùng chung cho H5, App, mini-program).
export function createApp() {
  const app = createSSRApp(App);
  app.use(Pinia.createPinia());
  return { app, Pinia };
}
