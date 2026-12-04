import { createServer, type Server } from 'node:http';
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

export interface App {
  server: Server;
  store: Store;
  bus: EventBus;
  hub: Hub;
  simulator: TelemetrySimulator;
  close(): Promise<void>;
}

export interface AppOptions {
  seed?: number;
  machineCount?: number;
  /** false trong test để điều khiển tick bằng tay. */
  simulate?: boolean;
}

export function createApp(options: AppOptions = {}): App {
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

  const server = createServer((req, res) => {
    const target = req.url?.startsWith(API_BASE_PATH) ? api : dev;
    void target.handle(req, res);
  });
  server.on('upgrade', (req, socket, head) => hub.handleUpgrade(req, socket, head));

  if (options.simulate !== false) simulator.start();

  return {
    server,
    store,
    bus,
    hub,
    simulator,
    close: () =>
      new Promise<void>((resolve) => {
        simulator.stop();
        hub.close();
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
