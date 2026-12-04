import type { ApiError, ApiErrorCode } from '@factory-pulse/contracts';
import { isAxiosError } from 'axios';

/** Lỗi đã chuẩn hoá cho UI: luôn có shape ApiError + HTTP status (0 = không tới được server). */
export class AppError extends Error implements ApiError {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details?: Record<string, string>;
  readonly traceId?: string;

  constructor(init: ApiError & { status: number }) {
    super(init.message);
    this.name = 'AppError';
    this.code = init.code;
    this.status = init.status;
    if (init.details) this.details = init.details;
    if (init.traceId) this.traceId = init.traceId;
  }
}

function isApiErrorBody(data: unknown): data is ApiError {
  return typeof data === 'object' && data !== null && typeof (data as ApiError).code === 'string' && typeof (data as ApiError).message === 'string';
}

export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (isAxiosError(err)) {
    const status = err.response?.status ?? 0;
    const data: unknown = err.response?.data;
    if (isApiErrorBody(data)) return new AppError({ ...data, status });
    if (status === 0) {
      return new AppError({ code: 'INTERNAL_ERROR', message: 'Không kết nối được server. Kiểm tra mock-server đã chạy chưa.', status });
    }
    return new AppError({ code: 'INTERNAL_ERROR', message: `Lỗi HTTP ${status}`, status });
  }
  return new AppError({ code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Lỗi không xác định', status: 0 });
}
