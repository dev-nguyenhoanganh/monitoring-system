// Backend giả cho bản demo H5 (`pnpm build:demo`): toàn bộ mock-server chạy trong tab, giống apps/web/src/demo.
// Chỉ được import động khi IS_DEMO → bản build thường không chứa module này.
import { createMockCore } from '@factory-pulse/mock-server/core';
import { DemoSocket } from '@factory-pulse/realtime/demo';
import { createCoreTransport } from './core-transport';

const core = createMockCore();

export const demoTransport = createCoreTransport((req) => core.api.dispatch(req), { minLatencyMs: 80, maxLatencyMs: 200 });

/** WebSocket giả nối vào Hub của mock trong tab (dùng chung DemoSocket với web). */
export const createDemoSocket = (url: string) => new DemoSocket(url, core.hub);
