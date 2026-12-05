// Tầng transport: một request HTTP ở dạng thuần (không phụ thuộc uni / axios).
// - App và H5 thật: `uniTransport` gọi `uni.request`.
// - Bản demo và test: transport trả lời bằng router của mock-server ngay trong process (src/demo).
// Nhờ tách ra, toàn bộ logic token/refresh/lỗi trong http.ts test được mà không cần runtime UniApp.

export interface TransportRequest {
  // uni.request không hỗ trợ PATCH trên mọi nền tảng → API mobile chỉ dùng các method này.
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** URL đầy đủ hoặc path, đã ghép query. */
  url: string;
  headers: Record<string, string>;
  /** Body đã là object; transport tự serialize. */
  data?: unknown;
  timeoutMs?: number;
}

export interface TransportResponse {
  /** 0 = không tới được server (mất mạng, timeout, DNS...). */
  status: number;
  data: unknown;
}

export type Transport = (req: TransportRequest) => Promise<TransportResponse>;

/** Transport thật. `uni.request` không reject theo HTTP status: chỉ `fail` khi không có response. */
export const uniTransport: Transport = (req) =>
  new Promise((resolve) => {
    uni.request({
      url: req.url,
      method: req.method,
      header: req.headers,
      ...(req.data === undefined ? {} : { data: req.data as UniApp.RequestOptions['data'] }),
      timeout: req.timeoutMs ?? 15_000,
      dataType: 'json',
      success: (res) => resolve({ status: res.statusCode, data: res.data }),
      fail: () => resolve({ status: 0, data: null }),
    });
  });
