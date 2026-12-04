import { API_BASE_PATH, WS_PATH } from '@factory-pulse/contracts';
import { createApp } from './app';
import { getChaos } from './chaos';
import { config } from './config';
import { DEMO_PASSWORD } from './data/seed';

const app = createApp();

app.server.listen(config.port, config.host, () => {
  const base = `http://localhost:${config.port}`;
  console.log(`
FactoryPulse mock server
  REST   ${base}${API_BASE_PATH}
  WS     ws://localhost:${config.port}${WS_PATH}?token=<accessToken>
  Chaos  ${getChaos().enabled ? 'ON' : 'off'}  (GET/PATCH ${base}/__chaos, POST ${base}/__chaos/on|off)
  Users  admin / supervisor / operator  (password: ${DEMO_PASSWORD})
  Token  access TTL ${config.accessTokenTtlSec}s, ${config.machineCount} máy, tick ${config.telemetryIntervalMs}ms
`);
});

const shutdown = () => {
  console.log('\nĐang tắt mock server…');
  void app.close().then(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
