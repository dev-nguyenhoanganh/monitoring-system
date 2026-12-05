// Backend giả cho bản demo H5 (`pnpm build:demo`): toàn bộ mock-server chạy trong tab, giống apps/web/src/demo.
// Chỉ được import động khi IS_DEMO → bản build thường không chứa module này.
import { createMockCore } from '@factory-pulse/mock-server/core';
import { createCoreTransport } from './core-transport';

const core = createMockCore();

export const demoTransport = createCoreTransport((req) => core.api.dispatch(req), { minLatencyMs: 80, maxLatencyMs: 200 });
