import type { PlainRequest, PlainResponse } from '@factory-pulse/mock-server/core';
import axios, { AxiosError, AxiosHeaders, type AxiosAdapter, type AxiosResponse } from 'axios';

export interface DemoAdapterOptions {
  /** Độ trễ giả lập mỗi request, để loading/skeleton vẫn hiện như khi gọi server thật. */
  minLatencyMs?: number;
  maxLatencyMs?: number;
}

/**
 * Axios adapter trả lời bằng router của mock-server ngay trong tab, thay cho request mạng.
 * Interceptor của http client (gắn token, refresh khi 401, retry) vẫn chạy như với server thật
 * vì chỉ tầng transport bị thay.
 */
export function createDemoAdapter(
  dispatch: (req: PlainRequest) => Promise<PlainResponse>,
  { minLatencyMs = 50, maxLatencyMs = 150 }: DemoAdapterOptions = {},
): AxiosAdapter {
  return async (config) => {
    await new Promise((r) => setTimeout(r, minLatencyMs + Math.random() * (maxLatencyMs - minLatencyMs)));

    // getUri ghép baseURL + url + params như axios làm khi gửi thật.
    const url = new URL(axios.getUri(config), location.origin);
    const headers: PlainRequest['headers'] = {};
    for (const [name, value] of Object.entries(AxiosHeaders.from(config.headers).toJSON())) {
      if (value != null) headers[name.toLowerCase()] = String(value);
    }
    // Lúc tới adapter, axios đã chạy transformRequest → body JSON đã là chuỗi.
    const res = await dispatch({
      method: (config.method ?? 'get').toUpperCase(),
      url: url.pathname + url.search,
      headers,
      ...(typeof config.data === 'string' ? { body: config.data } : {}),
    });

    const response: AxiosResponse = {
      status: res.status,
      statusText: String(res.status),
      headers: new AxiosHeaders({ 'content-type': 'application/json' }),
      config,
      request: {},
      // Trả chuỗi JSON (axios tự parse) → UI nhận bản sao, không sửa nhầm object trong store của mock.
      data: res.body === undefined ? '' : JSON.stringify(res.body),
    };
    if (!config.validateStatus || config.validateStatus(res.status)) return response;
    const code = res.status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST;
    throw new AxiosError(`Request failed with status code ${res.status}`, code, config, response.request, response);
  };
}
