/** ISO-8601 UTC timestamp, ví dụ "2026-12-03T08:30:00Z". */
export type IsoDateTime = string;

/** Mọi lỗi REST trả về cùng một shape (SRS 8.4 – consistent error handling). */
export interface ApiError {
  /** Mã lỗi ổn định để client rẽ nhánh, không parse `message`. */
  code: ApiErrorCode;
  message: string;
  /** Lỗi validate theo field, ví dụ { reasonCode: "required" }. */
  details?: Record<string, string>;
  /** Id để đối chiếu log server. */
  traceId?: string;
}

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'TOKEN_EXPIRED'
  | 'INVALID_REFRESH_TOKEN'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INVALID_STATE_TRANSITION'
  | 'INTERNAL_ERROR';

export interface PageQuery {
  /** Bắt đầu từ 1. */
  page?: number;
  size?: number;
}

export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

export interface TimeRangeQuery {
  from?: IsoDateTime;
  to?: IsoDateTime;
}
