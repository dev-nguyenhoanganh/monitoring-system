import { API_BASE_PATH } from '@factory-pulse/contracts';
import { config } from './config';
import { seedStore } from './data/seed';
import { EventBus } from './domain/events';
import { Store } from './domain/store';
import { Router } from './http/router';
import { Hub } from './realtime/hub';
import { TelemetrySimulator } from './realtime/simulator';
import { registerAndonRoutes } from './routes/andon';
import { registerAuthRoutes } from './routes/auth';
import { registerDashboardRoutes } from './routes/dashboard';
import { registerDevRoutes } from './routes/dev';
import { registerJobRoutes } from './routes/jobs';
import { registerMachineRoutes } from './routes/machines';
import { registerSyncRoutes } from './routes/sync';

/**
 * Lõi mock không phụ thuộc Node: dữ liệu, simulator, Hub và router.
 * `app.ts` gắn nó vào node:http + `ws`; bản demo của apps/web gắn nó vào axios adapter + socket giả trong trình duyệt.
 */
export interface MockCore {
  store: Store;
  bus: EventBus;
  hub: Hub;
  simulator: TelemetrySimulator;
  /** Route dưới `API_BASE_PATH`. */
  api: Router;
  /** Route dev (/health, /__chaos, /__ws). */
  dev: Router;
  /** Dừng simulator và đóng mọi kết nối của Hub. */
  close(): void;
}

export interface CoreOptions {
  seed?: number;
  machineCount?: number;
  /** false trong test để điều khiển tick bằng tay. */
  simulate?: boolean;
}

export function createMockCore(options: CoreOptions = {}): MockCore {
  const store = new Store();
  seedStore(store, { seed: options.seed ?? config.seed, machineCount: options.machineCount ?? config.machineCount });
  const bus = new EventBus();
  const hub = new Hub(store, bus);
  const simulator = new TelemetrySimulator(store, bus, config.telemetryIntervalMs);

  const api = new Router(API_BASE_PATH);
  const deps = { store, bus };
  registerAuthRoutes(api, deps);
  registerMachineRoutes(api, deps);
  registerJobRoutes(api, deps);
  registerDashboardRoutes(api, deps);
  registerAndonRoutes(api, deps);
  registerSyncRoutes(api, deps);

  const dev = new Router();
  registerDevRoutes(dev, hub);

  if (options.simulate !== false) simulator.start();

  return {
    store,
    bus,
    hub,
    simulator,
    api,
    dev,
    close: () => {
      simulator.stop();
      hub.close();
    },
  };
}

export type { PlainRequest, PlainResponse } from './http/router';
export type { Hub, HubConnection, HubSocket } from './realtime/hub';
