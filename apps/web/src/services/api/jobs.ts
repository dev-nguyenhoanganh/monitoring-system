import type { DowntimeReason, Job, JobAction, JobActionRequest, JobListQuery, Page } from '@factory-pulse/contracts';
import { http } from '../http';

const enc = encodeURIComponent;

export const jobsApi = {
  list: (params: JobListQuery) => http.get<Page<Job>>('/jobs', { params }).then((r) => r.data),
  get: (id: string) => http.get<Job>(`/jobs/${enc(id)}`).then((r) => r.data),
  /** POST /jobs/{id}/start|pause|resume|stop. */
  action: (id: string, action: JobAction, body: JobActionRequest) =>
    http.post<Job>(`/jobs/${enc(id)}/${action.toLowerCase()}`, body).then((r) => r.data),
  downtimeReasons: () => http.get<DowntimeReason[]>('/downtime-reasons').then((r) => r.data),
};
