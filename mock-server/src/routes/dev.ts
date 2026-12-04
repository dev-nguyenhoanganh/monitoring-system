import { getChaos, patchChaos, setChaosPreset } from '../chaos';
import { HttpError, requireBody, type Router } from '../http/router';
import type { Hub } from '../realtime/hub';

/** Route phục vụ dev, nằm ngoài /api/v1 và không bị chaos tác động. */
export function registerDevRoutes(router: Router, hub: Hub): void {
  router.on('GET', '/health', { auth: false, noChaos: true }, () => ({
    status: 'UP',
    wsClients: hub.clientCount(),
    chaos: getChaos().enabled,
  }));

  router.on('GET', '/__chaos', { auth: false, noChaos: true }, () => getChaos());

  router.on('PATCH', '/__chaos', { auth: false, noChaos: true }, ({ body }) => patchChaos(requireBody(body)));

  router.on('POST', '/__chaos/:preset', { auth: false, noChaos: true }, ({ params }) => {
    if (params.preset !== 'on' && params.preset !== 'off') throw new HttpError(404, 'NOT_FOUND', 'Preset: on | off');
    return setChaosPreset(params.preset);
  });

  /** Ngắt mọi kết nối WS ngay lập tức, để test reconnect + resync. */
  router.on('POST', '/__ws/drop-all', { auth: false, noChaos: true }, () => ({ dropped: hub.dropAll() }));
}
