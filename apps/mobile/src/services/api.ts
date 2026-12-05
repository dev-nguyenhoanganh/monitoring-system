import type {
  AndonAlert,
  AndonAlertQuery,
  DowntimeReason,
  Job,
  JobAction,
  JobActionRequest,
  JobListQuery,
  LoginRequest,
  LoginResponse,
  LogoutRequest,
  Machine,
  Page,
  SyncBatchRequest,
  SyncBatchResponse,
  SyncStatusResponse,
} from '@factory-pulse/contracts';
import type { HttpClient } from './http';

const enc = encodeURIComponent;

/** Các endpoint mobile dùng (SRS mục 7). Type lấy từ contracts, không khai báo lại DTO. */
export function createApi(http: HttpClient) {
  return {
    auth: {
      login: (body: LoginRequest) => http.post<LoginResponse>('/auth/login', body, { skipAuth: true }),
      logout: (body: LogoutRequest) => http.post<void>('/auth/logout', body, { ignoreAuthErrors: true }),
    },
    jobs: {
      list: (query: JobListQuery) => http.get<Page<Job>>('/jobs', { params: { ...query } }),
      get: (id: string) => http.get<Job>(`/jobs/${enc(id)}`),
      /** POST /jobs/{id}/start|pause|resume|stop. */
      action: (id: string, action: JobAction, body: JobActionRequest) =>
        http.post<Job>(`/jobs/${enc(id)}/${action.toLowerCase()}`, body),
      downtimeReasons: () => http.get<DowntimeReason[]>('/downtime-reasons'),
    },
    andon: {
      /** Server đã lọc theo máy Operator được giao. */
      list: (query: AndonAlertQuery) => http.get<Page<AndonAlert>>('/andon/alerts', { params: { ...query } }),
    },
    sync: {
      /** FR-08: gửi batch event offline, server xử lý idempotent theo eventId. */
      events: (body: SyncBatchRequest) => http.post<SyncBatchResponse>('/sync/events', body),
      status: (deviceId: string) => http.get<SyncStatusResponse>('/sync/status', { params: { deviceId } }),
    },
    machines: {
      get: (id: string) => http.get<Machine>(`/machines/${enc(id)}`),
      list: (q?: string) => http.get<Page<Machine>>('/machines', { params: { q, size: 100 } }),
    },
  };
}

export type Api = ReturnType<typeof createApi>;
