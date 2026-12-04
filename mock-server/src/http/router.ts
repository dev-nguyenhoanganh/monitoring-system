import type { AccessTokenClaims, ApiError, ApiErrorCode, Role } from '@factory-pulse/contracts';
import { getChaos, roll } from '../chaos';
import { config } from '../config';
import { verifyJwt } from '../auth/jwt';
import { newId, sleep } from '../util';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly details?: Record<string, string>,
  ) {
    super(message);
  }
}

/**
 * Request không gắn với transport nào: adapter node:http (`node-adapter.ts`)
 * và bản demo chạy trong trình duyệt (apps/web/src/demo) đều tạo được.
 */
export interface PlainRequest {
  method: string;
  /** Path + query, ví dụ `/api/v1/machines?page=2`. */
  url: string;
  /** Tên header viết thường (giống node:http). */
  headers: Record<string, string | undefined>;
  /** Body dạng text (JSON), chưa parse. */
  body?: string;
}

export interface PlainResponse {
  status: number;
  /** `undefined` = không có body (204). Có giá trị → gửi dạng JSON. */
  body?: unknown;
}

export interface Ctx {
  headers: PlainRequest['headers'];
  params: Record<string, string>;
  query: URLSearchParams;
  body: unknown;
  /** Có khi route yêu cầu auth. */
  user: AccessTokenClaims;
}

/** Handler trả về giá trị → 200 JSON; trả `undefined` → 204; dùng `withStatus` cho mã khác. */
export type Handler = (ctx: Ctx) => unknown | Promise<unknown>;

const STATUS = Symbol('status');
export const withStatus = (status: number, body: unknown) => ({ [STATUS]: status, body });

interface RouteOptions {
  /** false = public; true = cần đăng nhập; Role[] = cần một trong các role. */
  auth: boolean | Role[];
  /** Bỏ qua chaos (dùng cho /health, /__chaos). */
  noChaos?: boolean;
}

interface Route {
  method: string;
  pattern: RegExp;
  keys: string[];
  handler: Handler;
  options: RouteOptions;
}

export class Router {
  private routes: Route[] = [];

  constructor(private readonly basePath = '') {}

  on(method: string, path: string, options: RouteOptions, handler: Handler): this {
    const keys: string[] = [];
    const source = (this.basePath + path).replace(/:([A-Za-z]+)/g, (_, key: string) => {
      keys.push(key);
      return '([^/]+)';
    });
    this.routes.push({ method, pattern: new RegExp(`^${source}/?$`), keys, handler, options });
    return this;
  }

  /** Lõi xử lý, không phụ thuộc transport: match → chaos → parse body → auth → handler → `{ status, body }`. */
  async dispatch(req: PlainRequest): Promise<PlainResponse> {
    const url = new URL(req.url, 'http://localhost');
    try {
      const match = this.match(req.method, url.pathname);
      if (!match) throw new HttpError(404, 'NOT_FOUND', `Không có route ${req.method} ${url.pathname}`);
      const { route, params } = match;

      if (!route.options.noChaos) await applyRestChaos();

      const ctx: Ctx = {
        headers: req.headers,
        params,
        query: url.searchParams,
        body: parseJson(req),
        user: undefined as unknown as AccessTokenClaims,
      };
      if (route.options.auth) ctx.user = authenticate(req.headers.authorization, route.options.auth);

      const result = await route.handler(ctx);
      if (result === undefined) return { status: 204 };
      if (typeof result === 'object' && result !== null && STATUS in result) {
        const r = result as { [STATUS]: number; body: unknown };
        return { status: r[STATUS], body: r.body };
      }
      return { status: 200, body: result };
    } catch (err) {
      return errorResponse(err);
    }
  }

  private match(method: string, pathname: string) {
    for (const route of this.routes) {
      if (route.method !== method) continue;
      const m = route.pattern.exec(pathname);
      if (!m) continue;
      const params: Record<string, string> = {};
      route.keys.forEach((key, i) => {
        try {
          params[key] = decodeURIComponent(m[i + 1]!);
        } catch {
          throw new HttpError(400, 'VALIDATION_ERROR', 'URL không hợp lệ');
        }
      });
      return { route, params };
    }
    return null;
  }
}

/** HttpError → body `ApiError` đúng contract; lỗi khác → 500. */
export function errorResponse(err: unknown): PlainResponse {
  const traceId = newId();
  if (err instanceof HttpError) {
    const body: ApiError = { code: err.code, message: err.message, traceId, ...(err.details ? { details: err.details } : {}) };
    return { status: err.status, body };
  }
  console.error(`[http] ${traceId}`, err);
  return { status: 500, body: { code: 'INTERNAL_ERROR', message: 'Lỗi server', traceId } satisfies ApiError };
}

function parseJson(req: PlainRequest): unknown {
  if (req.method === 'GET' || req.method === 'HEAD' || !req.body) return undefined;
  try {
    return JSON.parse(req.body);
  } catch {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Body không phải JSON hợp lệ');
  }
}

function authenticate(header = '', required: true | Role[]): AccessTokenClaims {
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw new HttpError(401, 'UNAUTHENTICATED', 'Thiếu Bearer token');
  const result = verifyJwt(token, config.jwtSecret);
  if (!result.ok) {
    if (result.reason === 'EXPIRED') throw new HttpError(401, 'TOKEN_EXPIRED', 'Access token đã hết hạn');
    throw new HttpError(401, 'UNAUTHENTICATED', 'Access token không hợp lệ');
  }
  if (Array.isArray(required) && !required.some((r) => result.claims.roles.includes(r))) {
    throw new HttpError(403, 'FORBIDDEN', `Cần một trong các role: ${required.join(', ')}`);
  }
  return result.claims;
}

async function applyRestChaos(): Promise<void> {
  const chaos = getChaos();
  if (!chaos.enabled) return;
  const { minLatencyMs, maxLatencyMs, errorRate } = chaos.rest;
  const delay = minLatencyMs + Math.random() * Math.max(0, maxLatencyMs - minLatencyMs);
  if (delay > 0) await sleep(delay);
  if (roll(errorRate)) throw new HttpError(500, 'INTERNAL_ERROR', 'Chaos: lỗi server ngẫu nhiên');
}

// ---------- helpers cho route ----------

export function requireBody<T extends object>(body: unknown): Partial<T> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Body phải là JSON object');
  }
  return body as Partial<T>;
}

export function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new HttpError(400, 'VALIDATION_ERROR', `${field} là bắt buộc`, { [field]: 'required' });
  }
  return value;
}

export function paginate<T>(items: T[], query: URLSearchParams) {
  const page = Math.max(1, Number(query.get('page') ?? 1) || 1);
  const size = Math.min(200, Math.max(1, Number(query.get('size') ?? 20) || 20));
  return { items: items.slice((page - 1) * size, page * size), page, size, total: items.length };
}
