import type { IncomingMessage, ServerResponse } from 'node:http';
import { config } from '../config';
import { errorResponse, HttpError, type PlainResponse, type Router } from './router';

const MAX_BODY_BYTES = 1024 * 1024;

/** Adapter node:http → `router.dispatch()`: CORS, đọc body, ghi JSON, log request. */
export async function handleNodeRequest(router: Router, req: IncomingMessage, res: ServerResponse): Promise<void> {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204).end();
    return;
  }
  const started = Date.now();
  let response: PlainResponse;
  try {
    response = await router.dispatch({
      method: req.method ?? 'GET',
      url: req.url ?? '/',
      headers: flattenHeaders(req.headers),
      body: await readBody(req),
    });
  } catch (err) {
    response = errorResponse(err);
  }

  if (response.body === undefined) res.writeHead(response.status).end();
  else {
    res.writeHead(response.status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(response.body));
  }
  if (config.logRequests) console.log(`[http] ${req.method} ${req.url?.split('?')[0]} → ${res.statusCode} (${Date.now() - started}ms)`);
}

function setCors(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type,X-Device-Id');
}

function flattenHeaders(headers: IncomingMessage['headers']): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(headers)) out[name] = Array.isArray(value) ? value.join(', ') : value;
  return out;
}

async function readBody(req: IncomingMessage): Promise<string | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'VALIDATION_ERROR', 'Body quá lớn');
    chunks.push(chunk as Buffer);
  }
  return chunks.length === 0 ? undefined : Buffer.concat(chunks).toString('utf8');
}
