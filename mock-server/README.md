# Mock server (Node + TS)

REST + WebSocket + sync endpoints implementing `packages/contracts`, with chaos modes
(latency, short token TTL, duplicate / out-of-order WS messages, random disconnects, sync conflicts).
Created in **Phase 0** (AI-generated, you review). Replaced by `backend/` in Phase 5.

## Chạy

```powershell
pnpm install          # ở root repo
pnpm mock             # http://localhost:4000, chaos tắt, token sống 15 phút
pnpm mock:chaos       # chaos bật, access token chỉ sống 60s
pnpm --filter @factory-pulse/mock-server test
```

Tài khoản demo (password `password`):

| Username | Role | Thấy gì |
|---|---|---|
| `admin` | ADMIN | Tất cả |
| `supervisor` | SUPERVISOR | 50 máy, dashboard, Andon |
| `operator` | OPERATOR | 10 máy `MCH-001..010` và Job của chúng; được start/pause/resume/stop và sync |

Env (tuỳ chọn): `PORT`, `TOKEN_TTL_SEC`, `REFRESH_TTL_SEC`, `MACHINE_COUNT`, `TELEMETRY_INTERVAL_MS`, `HEARTBEAT_INTERVAL_MS`, `SEED`, `CHAOS=on`, `LOG_REQUESTS=off`.

Dữ liệu nằm trong bộ nhớ. Restart server sẽ reset về seed (cùng `SEED` thì cùng dữ liệu).

## Endpoint

Base `/api/v1`, theo SRS mục 7:

- `POST /auth/login | /auth/refresh | /auth/logout`, `GET /auth/me`
- `GET /machines` (`q`, `lineId`, `status`, `page`, `size`), `GET /machines/:id`, `/machines/:id/telemetry`, `/machines/:id/timeline`
- `GET /jobs` (`machineId`, `status`, `mine`), `GET /jobs/:id`, `POST /jobs/:id/start|pause|resume|stop`
- `GET /dashboard/summary | /oee | /production | /downtime` (`from`, `to`, `lineId`, `groupBy`, `interval`)
- `GET /andon/alerts`, `POST /andon/alerts/:id/acknowledge | /resolve`
- `POST /sync/events`, `GET /sync/status?deviceId=`

Thêm ngoài SRS (mock tự thêm cho tiện): `GET /lines`, `GET /downtime-reasons`, `GET /andon/alerts/:id`.

Lỗi luôn có dạng `ApiError { code, message, details?, traceId }`. Access token hết hạn → `401 TOKEN_EXPIRED`.

Thao tác Job online và sync offline dùng chung bộ đếm `sequence` theo (deviceId, jobId). Client vừa online vừa offline nên gửi `sequence` trong body và header `X-Device-Id` khi gọi `POST /jobs/:id/<action>`, để event offline tiếp theo không bị coi là thiếu sequence.

Operator chỉ thấy máy, Job, cảnh báo và telemetry WS của 10 máy được giao, kể cả khi subscribe kênh `factory:`.

## WebSocket

`ws://localhost:4000/ws?token=<accessToken>`. Xem ADR-0002.

```jsonc
// client → server
{ "type": "SUBSCRIBE", "id": "c-1", "ts": "…", "payload": { "channels": ["factory:FAC-001"] } }
// server → client
{ "type": "MACHINE_TELEMETRY_UPDATED", "id": "…", "ts": "…", "payload": { "machineId": "MCH-001", "sequence": 42, … } }
```

Server gửi: `WELCOME`, `HEARTBEAT` (mặc định 15s), `SUBSCRIBED`, `ERROR`, các event của FR-05, và thêm `ANDON_ALERT_ACKNOWLEDGED` (ngoài SRS).

## Chaos mode

Xem và đổi lúc đang chạy, không cần restart:

```powershell
curl http://localhost:4000/__chaos
curl -X POST http://localhost:4000/__chaos/on
curl -X PATCH http://localhost:4000/__chaos -H "Content-Type: application/json" -d '{\"ws\":{\"disconnectMode\":\"silent\",\"disconnectEverySec\":20}}'
curl -X POST http://localhost:4000/__ws/drop-all   # ngắt mọi WS ngay để test reconnect
```

| Nhóm | Tham số | Frontend phải xử lý gì |
|---|---|---|
| `rest` | `minLatencyMs`, `maxLatencyMs`, `errorRate` | Loading state, retry, hiển thị lỗi |
| `ws` | `duplicateRate` | Dedupe theo `id` |
| `ws` | `outOfOrderRate`, `outOfOrderDelayMs` | Bỏ bản tin có `sequence` cũ |
| `ws` | `disconnectEverySec`, `disconnectMode: close` | Reconnect với exponential backoff + jitter, resync bằng REST |
| `ws` | `disconnectMode: silent` | Socket vẫn mở nhưng không còn heartbeat → phát hiện "chết im" bằng timeout |
| `sync` | `failRate` | Event `FAILED` (retryable) chặn các event sau trong cùng stream → retry theo thứ tự |
| (env) | `TOKEN_TTL_SEC=60` | Single-flight refresh khi nhiều request cùng bị 401 |

## Cấu trúc

```text
src/
  main.ts                 khởi động server Node
  core.ts                 lõi không phụ thuộc Node: store, seed, bus, Hub, simulator, router (bản demo web dùng lại)
  app.ts                  gắn lõi vào node:http + ws
  config.ts / chaos.ts    cấu hình và chaos runtime
  platform/               crypto.ts (node:crypto) và crypto.browser.ts; code khác import qua `#crypto`
  auth/                   JWT HS256 tối giản
  http/router.ts          router nhỏ, không phụ thuộc transport: `dispatch({ method, url, headers, body })` → `{ status, body }`
  http/node-adapter.ts    node:http → router: CORS, đọc body, ghi JSON, log
  routes/                 mỗi nhóm API một file
  domain/                 store trong bộ nhớ, state machine Job, sync service, metrics OEE, event bus
  realtime/               hub.ts (kênh, quyền, heartbeat, chaos qua interface `HubSocket`), ws-gateway.ts (transport `ws`), simulator telemetry
  data/seed.ts            50 máy, 3 user, 30 Job, alert ban đầu (deterministic)
test/                     Vitest: state machine, JWT, sync (kịch bản FR-08), REST, WS, lõi transport-free (core.test.ts)
```

OEE, production trend và downtime là **số liệu mô phỏng** (`simulated: true`) theo lịch 3 ca × 8 giờ, ideal speed 1500 sp/giờ (FR-10 Important Note).
