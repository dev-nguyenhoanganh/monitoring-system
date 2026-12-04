import type { Job } from '@factory-pulse/contracts';
import { http } from '../http';

export const jobsApi = {
  get: (id: string) => http.get<Job>(`/jobs/${encodeURIComponent(id)}`).then((r) => r.data),
};
