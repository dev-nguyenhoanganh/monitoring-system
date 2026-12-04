import type { AndonAlert, AndonAlertQuery, Page, ResolveAlertRequest } from '@factory-pulse/contracts';
import { http } from '../http';

const enc = encodeURIComponent;

export const andonApi = {
  list: (params: AndonAlertQuery) => http.get<Page<AndonAlert>>('/andon/alerts', { params }).then((r) => r.data),
  get: (id: string) => http.get<AndonAlert>(`/andon/alerts/${enc(id)}`).then((r) => r.data),
  acknowledge: (id: string) => http.post<AndonAlert>(`/andon/alerts/${enc(id)}/acknowledge`).then((r) => r.data),
  resolve: (id: string, body: ResolveAlertRequest) =>
    http.post<AndonAlert>(`/andon/alerts/${enc(id)}/resolve`, body).then((r) => r.data),
};
