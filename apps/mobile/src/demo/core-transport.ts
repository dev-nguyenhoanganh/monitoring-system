import type { PlainRequest, PlainResponse } from '@factory-pulse/mock-server/core';
import type { Transport } from '@/services/transport';

export interface CoreTransportOptions {
  /** Độ trễ giả lập để loading vẫn hiện như gọi server thật. */
  minLatencyMs?: number;
  maxLatencyMs?: number;
}

/**
 * Transport trả lời bằng router của mock-server trong cùng process.
 * Dùng cho bản demo H5 và cho test tích hợp (Vitest) → test chạy đúng route/nghiệp vụ của mock.
 */
export function createCoreTransport(
  dispatch: (req: PlainRequest) => Promise<PlainResponse>,
  { minLatencyMs = 0, maxLatencyMs = 0 }: CoreTransportOptions = {},
): Transport {
  return async (req) => {
    if (maxLatencyMs > 0) {
      await new Promise((r) => setTimeout(r, minLatencyMs + Math.random() * (maxLatencyMs - minLatencyMs)));
    }
    // Chỉ lấy path + query: router của mock khớp theo `/api/v1/...`.
    const url = new URL(req.url, 'http://demo.local');
    const headers: PlainRequest['headers'] = {};
    for (const [k, v] of Object.entries(req.headers)) headers[k.toLowerCase()] = v;
    const res = await dispatch({
      method: req.method,
      url: url.pathname + url.search,
      headers,
      ...(req.data === undefined ? {} : { body: JSON.stringify(req.data) }),
    });
    // Bản sao JSON: UI không giữ tham chiếu tới object trong store của mock.
    return { status: res.status, data: res.body === undefined ? null : JSON.parse(JSON.stringify(res.body)) };
  };
}
