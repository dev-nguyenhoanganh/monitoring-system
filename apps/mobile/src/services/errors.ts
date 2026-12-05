import type { ApiError, ApiErrorCode } from '@factory-pulse/contracts';

/** Lỗi đã chuẩn hoá cho UI: luôn có shape ApiError + HTTP status (0 = không tới được server). */
export class AppError extends Error implements ApiError {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details?: Record<string, string>;

  constructor(init: ApiError & { status: number }) {
    super(init.message);
    this.name = 'AppError';
    this.code = init.code;
    this.status = init.status;
    if (init.details) this.details = init.details;
  }

  /** Không tới được server: offline, timeout. */
  get isNetwork(): boolean {
    return this.status === 0;
  }
}

function isApiErrorBody(data: unknown): data is ApiError {
  return (
    typeof data === 'object' &&
    data !== null &&
    typeof (data as ApiError).code === 'string' &&
    typeof (data as ApiError).message === 'string'
  );
}

export function fromResponse(status: number, data: unknown): AppError {
  if (isApiErrorBody(data)) return new AppError({ ...data, status });
  if (status === 0) {
    return new AppError({ code: 'INTERNAL_ERROR', message: 'Không kết nối được server. Kiểm tra mạng hoặc mock-server.', status });
  }
  return new AppError({ code: 'INTERNAL_ERROR', message: `Lỗi HTTP ${status}`, status });
}

export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  return new AppError({ code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Lỗi không xác định', status: 0 });
}

/** Thông báo ngắn cho Operator theo mã lỗi ổn định (không parse message). */
export function describeError(err: unknown): string {
  const e = toAppError(err);
  switch (e.code) {
    case 'INVALID_STATE_TRANSITION':
    case 'CONFLICT':
      return `Không thực hiện được: ${e.message}`;
    default:
      return e.message;
  }
}
