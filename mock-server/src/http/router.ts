import type { IncomingMessage, ServerResponse } from 'node:http';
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

export interface Ctx {
  req: IncomingMessage;
  res: ServerResponse;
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

const MAX_BODY_BYTES = 1024 * 1024;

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

  async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    setCors(res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    const url = new URL(req.url ?? '/', 'http://localhost');
    const started = Date.now();

    try {
      const match = this.match(req.method ?? 'GET', url.pathname);
      if (!match) throw new HttpError(404, 'NOT_FOUND', `Không có route ${req.method} ${url.pathname}`);
      const { route, params } = match;

      if (!route.options.noChaos) await applyRestChaos();

      const ctx: Ctx = {
        req,
        res,
        params,
        query: url.searchParams,
        body: await readJson(req),
        user: undefined as unknown as AccessTokenClaims,
      };
      if (route.options.auth) ctx.user = authenticate(req, route.options.auth);

      const result = await route.handler(ctx);
      if (result === undefined) res.writeHead(204).end();
      else if (typeof result === 'object' && result !== null && STATUS in result) {
        const r = result as { [STATUS]: number; body: unknown };
        sendJson(res, r[STATUS], r.body);
      } else sendJson(res, 200, result);
    } catch (err) {
      const traceId = newId();
      if (err instanceof HttpError) {
        const body: ApiError = { code: err.code, message: err.message, traceId, ...(err.details ? { details: err.details } : {}) };
        sendJson(res, err.status, body);
      } else {
        console.error(`[http] ${traceId}`, err);
        sendJson(res, 500, { code: 'INTERNAL_ERROR', message: 'Lỗi server', traceId } satisfies ApiError);
      }
    } finally {
      if (config.logRequests) console.log(`[http] ${req.method} ${url.pathname} → ${res.statusCode} (${Date.now() - started}ms)`);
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

function setCors(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type,X-Device-Id');
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'VALIDATION_ERROR', 'Body quá lớn');
    chunks.push(chunk as Buffer);
  }
  if (chunks.length === 0) return undefined;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Body không phải JSON hợp lệ');
  }
}

function authenticate(req: IncomingMessage, required: true | Role[]): AccessTokenClaims {
  const header = req.headers.authorization ?? '';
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
