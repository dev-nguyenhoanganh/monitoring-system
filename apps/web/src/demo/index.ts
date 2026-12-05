// Backend giả cho bản demo (`vite build --mode demo`): toàn bộ mock-server chạy trong tab.
// Chỉ được import động khi `import.meta.env.MODE === 'demo'` → build thường không chứa module này.
// Không lưu gì: tải lại trang là seed lại dữ liệu.
import { createMockCore } from '@factory-pulse/mock-server/core';
import type { WebSocketFactory } from '@/realtime';
import { createDemoAdapter } from './axios-adapter';
import { DemoSocket } from '@factory-pulse/realtime/demo';

const core = createMockCore();

export const demoAdapter = createDemoAdapter((req) => core.api.dispatch(req));

export const createDemoSocket: WebSocketFactory = (url) => new DemoSocket(url, core.hub);
