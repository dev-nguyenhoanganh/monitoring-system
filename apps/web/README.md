# Web Dashboard (`@factory-pulse/web`)

Vue 3 + TypeScript + Vite. Phase 1 trong `docs/learning/ROADMAP.md`: login, phân quyền theo role, layout, Machine List, Machine Detail. Phase 2 (#6): WebSocket realtime + Dashboard ECharts. Chạy hoàn toàn trên `mock-server`.

## Chạy

Từ root repo:

```powershell
pnpm install
pnpm dev          # mock-server :4000 + web :5173 cùng lúc
pnpm dev:chaos    # như trên nhưng mock bật chaos (token 60s, latency, lỗi 500 ngẫu nhiên)
```

Mở http://localhost:5173 và đăng nhập bằng một tài khoản demo (nút bấm nhanh có sẵn ở trang login, password `password`):

| Username | Role | Trang đầu tiên | Menu |
|---|---|---|---|
| `admin` | ADMIN | `/dashboard` | Dashboard, Máy móc, Andon, Jobs |
| `supervisor` | SUPERVISOR | `/dashboard` | Dashboard, Máy móc, Andon, Jobs |
| `operator` | OPERATOR | `/machines` | Máy móc, Jobs (chỉ 10 máy được phân công) |

Hướng dẫn thao tác từng màn hình cho người dùng: [docs/guide](../../docs/guide/README.md).

## Script

| Lệnh (trong `apps/web`, hoặc `pnpm --filter @factory-pulse/web <lệnh>`) | Việc |
|---|---|
| `pnpm dev` | Vite dev server, proxy `/api` và `/ws` tới mock-server |
| `pnpm build` | `vue-tsc --noEmit` rồi `vite build` ra `dist/` |
| `pnpm build:demo` | Bản demo tĩnh, mock chạy trong trình duyệt (xem mục "Bản demo tĩnh") |
| `pnpm dev:demo` | Dev server ở chế độ demo, không cần chạy mock-server |
| `pnpm preview` | Serve thử bản build |
| `pnpm typecheck` | Chỉ type-check |
| `pnpm test` | Vitest (jsdom) |

## Cấu hình

Xem `.env.example`. Muốn đổi thì tạo `.env.local` (không commit).

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `VITE_API_BASE` | `/api/v1` | Base URL REST mà browser gọi |
| `VITE_MOCK_TARGET` | `http://localhost:4000` | Đích proxy của Vite dev server cho `/api` và `/ws` |
| `VITE_WS_URL` | (trống) | URL WebSocket đầy đủ, ví dụ `wss://api.example.com/ws`. Trống = `ws(s)://<host trang>/ws` qua proxy |
| `VITE_BASE` | `/` | Base path lúc build, ví dụ `/monitoring-system/` khi host dưới sub-path (GitHub Pages) |

## Cấu trúc

```text
src/
  main.ts                 tạo app, gắn Pinia/Router/Element Plus, nối AuthBridge cho http client
  app/                    App.vue, AppLayout.vue (header + sidebar), menu.ts (lọc menu theo role)
  router/                 index.ts (routes + guard), access.ts (logic phân quyền thuần, có test)
  stores/auth.ts          Pinia setup store: token, user, login/logout, persist localStorage
  services/
    http-client.ts        Axios factory: Bearer, single-flight refresh (+ `refreshAccessToken()`), retry GET, chuẩn hoá lỗi
    http.ts               instance dùng trong app
    errors.ts             AppError (shape ApiError + HTTP status)
    device.ts             deviceId `WEB-<uuid>` gửi khi login
    api/                  auth, machines, jobs, dashboard
  realtime/               Lớp Vue (connection, composable) trên client dùng chung `@factory-pulse/realtime` — xem mục "Realtime"
  demo/                   chỉ có trong bản demo: axios adapter + WebSocket giả nối với mock-server chạy trong tab
  charts/                 ECharts import theo module, useECharts, BaseChart.vue
  stores/machines.ts      Map<machineId, MachineState> realtime cho dashboard
  features/
    auth/                 LoginView
    machines/             MachineListView, MachineDetailView (realtime), StatusTimeline, list-query.ts, timeline.ts
    dashboard/            DashboardView, KPI, lưới trạng thái máy, 4 chart, metrics.ts
    errors/               403, 404
  components/             MachineStatusTag, ComingSoon, ConnectionIndicator (header)
  composables/            useDebounceFn, useThrottledComputed
  styles/                 tokens + global SCSS
  utils/                  storage (localStorage an toàn), format
```

## Bản demo tĩnh (#29)

GitHub Pages hay Firebase Hosting chỉ phục vụ file tĩnh, không chạy được `mock-server`. Bản demo đóng gói lõi của mock-server (`@factory-pulse/mock-server/core`: store, seed, simulator, routes, Hub) vào bundle và chạy ngay trong tab.

```bash
# Từ root repo. Host dưới sub-path (https://<user>.github.io/monitoring-system/):
VITE_BASE=/monitoring-system/ pnpm build:demo
# Host ở root domain (Firebase Hosting): bỏ VITE_BASE
pnpm build:demo
```

Upload `apps/web/dist/` lên static host bất kỳ. Không cần cấu hình rewrite.

Cách hoạt động (`src/demo/`, chỉ load khi `import.meta.env.MODE === 'demo'`):

- REST: `services/http.ts` gắn axios adapter `demo/axios-adapter.ts` → gọi `router.dispatch()` của mock (thêm latency 50–150 ms). Interceptor token/refresh/retry vẫn chạy như với server thật.
- WebSocket: `main.ts` gọi `setSocketFactory()` với `DemoSocket` → nối realtime client với `Hub` trong tab. Message WELCOME, SUBSCRIBE, event, HEARTBEAT giữ nguyên protocol.
- `node:crypto` → `mock-server/src/platform/crypto.browser.ts` (SHA-256/HMAC bằng JS thuần, password "hash" giả). Vite chọn file này nhờ điều kiện `browser` trong field `imports` (`#crypto`) của `mock-server/package.json`.
- Router dùng hash history (`/#/machines`) → F5 ở mọi trang vẫn chạy trên host không có rewrite.
- Header và trang login có nhãn "Demo". Không có chaos, không lưu gì: tải lại trang là seed lại dữ liệu (token cũ hết hạn thì đăng nhập lại).

Build thường (`pnpm build`) loại bỏ nhánh demo lúc build, bundle không chứa mã mock. Bản demo lớn hơn khoảng 50 KB JS (≈ 20 KB gzip).

## Luồng token (FR-01)

1. Login → lưu `accessToken`, `refreshToken`, `user` vào Pinia và `localStorage` (`fp.session`).
2. Mỗi request gắn `Authorization: Bearer <accessToken>`.
3. Server trả `401 TOKEN_EXPIRED` → interceptor gọi `/auth/refresh` **một lần duy nhất** dù có nhiều request cùng lỗi (các request khác chờ chung một promise), lưu cặp token mới (refresh token bị xoay vòng) rồi gửi lại từng request.
4. Refresh trả 401 (`INVALID_REFRESH_TOKEN`) hoặc request bị `401 UNAUTHENTICATED` → xoá session, về `/login?redirect=<trang cũ>&expired=1`.
5. Refresh lỗi tạm thời (mạng/5xx) → thử lại 1 lần, không đăng xuất. GET lỗi mạng/5xx cũng được retry 1 lần.

Thử: chạy mock với token sống 10 giây rồi thao tác bình thường, bạn vẫn đăng nhập (xem tab Network để thấy `/auth/refresh`).

```powershell
$env:TOKEN_TTL_SEC=10; pnpm mock    # terminal 1 (PowerShell)
pnpm web                             # terminal 2
```

## Andon và Jobs (#7)

| Trang | Role | Việc làm được |
|---|---|---|
| `/andon` | ADMIN, SUPERVISOR | Lọc theo trạng thái/mức độ, xem chi tiết, **Xác nhận** (chỉ khi `OPEN`), **Xử lý** kèm ghi chú (khi chưa `RESOLVED`). Badge đỏ trên menu = số alert `OPEN`. |
| `/jobs` | Mọi role | Lọc theo trạng thái/máy, `Của tôi` (operator). `/jobs?id=JOB-001` mở thẳng chi tiết Job. |

- Mức độ hiển thị bằng **icon + chữ + màu** (không chỉ màu, cho người mù màu): Nghiêm trọng (dấu ×), Cảnh báo (dấu !), Thông tin (chữ i).
- Chỉ **Operator** thấy nút Start / Pause / Resume / Stop; nút bật theo state machine FR-06 (`JOB_TRANSITIONS` trong `@factory-pulse/contracts`, dùng chung với mock-server). Pause bắt buộc chọn lý do (`GET /downtime-reasons`), Stop phải xác nhận.
- Mỗi thao tác gửi `eventId` UUID mới + `timestamp`; nút bị khoá khi request đang bay (chống double-submit). Lỗi `409` → hiện message server và tải lại Job/alert.
- Dữ liệu nằm trong Pinia store `stores/andon.ts`, `stores/jobs.ts`, cập nhật realtime qua WebSocket (#18):
  - `ANDON_ALERT_*` (kênh `factory:<id>`) → `useAndonStore().upsertAlert(alert)`, xử lý một chỗ trong `useAndonBadge` (AppLayout) nên badge cập nhật ở mọi trang. Alert mới hiện notification góc phải dưới; `CRITICAL` giữ đến khi đóng, bấm vào để mở `/andon`.
  - `JOB_STATUS_CHANGED` (kênh `jobs`) → `useJobsStore().upsertJob(job)` khi đang ở trang Jobs.
  - Sau reconnect (`useResync`): `reload({ silent: true })`, `refreshOpenCount()`, `refreshCurrent()`.
  - REST poll mỗi 60 giây làm lưới an toàn khi lỡ event.

## Realtime (FR-05, ADR-0002)

Một WebSocket duy nhất cho cả app (`src/realtime/`, lõi TS thuần ở `packages/realtime`, dùng chung với app mobile), mở sau khi đăng nhập và đóng khi đăng xuất/hết phiên (`installRealtime` trong `main.ts`).

| Cơ chế | Cách làm |
|---|---|
| Kết nối | `ws(s)://<host>/ws?token=<accessToken>`; token đọc lúc mở socket nên lần reconnect sau refresh dùng token mới |
| Token hết hạn | Server đóng `4402`/`4401` → `http.refreshAccessToken()` (single-flight chung với interceptor 401) → reconnect |
| Reconnect | Exponential backoff + full jitter: chờ ngẫu nhiên trong `[0, min(30s, 1s·2^n)]`; về 0 sau 10s kết nối ổn định |
| "Chết im" | Không nhận message nào trong 2 × `heartbeatIntervalMs` (từ `WELCOME`, mặc định 15s) → bỏ socket, reconnect |
| Subscription | Đếm tham chiếu theo kênh: `SUBSCRIBE` khi có người đầu tiên, `UNSUBSCRIBE` khi người cuối huỷ; gửi lại toàn bộ sau reconnect |
| Dedupe | Bỏ message trùng `id` (LRU 2000 id); bỏ telemetry/status có `sequence` cũ hơn bản đã nhận của cùng máy |
| Resync | Sau mỗi lần `WELCOME`, phát sự kiện `resync` → store/trang gọi lại REST snapshot; delta đến trong lúc chờ snapshot được giữ lại rồi phát lại |

Trạng thái hiển thị ở header (chấm xanh/vàng/đỏ, "thử lại sau Xs"; bấm khi đang mất kết nối để thử ngay).

### API cho feature khác (ví dụ Andon/Jobs ở #7)

```ts
import { useRealtime, useRealtimeEvent, useResync, useRealtimeState, realtime } from '@/realtime';

// 1) Subscribe một kênh trong vòng đời component (tự UNSUBSCRIBE khi unmount).
//    Kênh có thể là getter/ref: đổi giá trị thì huỷ kênh cũ, subscribe kênh mới; null = không subscribe.
useRealtime('jobs', (msg) => {
  if (msg.type === 'JOB_STATUS_CHANGED') upsertJob(msg.payload); // payload: Job (đã thu hẹp kiểu)
});
useRealtime(() => `factory:${auth.user!.factoryIds[0]}` as const, (msg) => {
  switch (msg.type) {
    case 'ANDON_ALERT_CREATED':
    case 'ANDON_ALERT_ACKNOWLEDGED':
    case 'ANDON_ALERT_RESOLVED':
      upsertAlert(msg.payload); // AndonAlert
  }
});

// 2) Nghe theo loại event (không tự subscribe kênh; cần nơi khác subscribe kênh tương ứng).
useRealtimeEvent('ANDON_ALERT_CREATED', (msg) => notify(msg.payload.message));

// 3) Refetch snapshot REST sau mỗi lần (re)connect — WS chỉ mang delta, không đảm bảo giao đủ.
useResync(() => void reload());

// 4) Trạng thái kết nối reactive: status ('connecting' | 'open' | 'reconnecting' | 'closed'),
//    attempt, lastMessageAt, nextRetryAt, lastCloseCode.
const rt = useRealtimeState();

// Ngoài component: realtime.subscribe(channel, handler) / realtime.on(type, handler) / realtime.onResync(fn) đều trả hàm huỷ.
```

Kênh nhận gì (envelope không có tên kênh, client suy ra theo payload — `packages/realtime/src/channels.ts`):

| Kênh | Event |
|---|---|
| `factory:<id>` | `MACHINE_*`, `ANDON_ALERT_*` có `factoryId` khớp |
| `machine:<id>` | `MACHINE_*`, `ANDON_ALERT_*`, `JOB_STATUS_CHANGED` có `machineId` khớp |
| `jobs` | `JOB_STATUS_CHANGED`, `SYNC_COMPLETED` |

## Dashboard (FR-03)

`/dashboard` (ADMIN, SUPERVISOR):

- **KPI**: tổng máy, đang chạy, chờ, dừng, sản lượng tính trực tiếp từ store máy realtime (gom render mỗi 500ms); Andon đang mở + OEE từ `/dashboard/summary` (làm mới mỗi 30s, khi reconnect và ~1,5s sau khi có Andon mới/đã xử lý).
- **Lưới 50 máy**: màu theo trạng thái, tooltip nhiệt độ/tốc độ/sequence, viền đỏ khi ≥ 85°C, bấm để mở chi tiết máy. Mỗi máy là một object `shallowReactive` riêng nên một bản tin chỉ re-render ô của máy đó.
- **Chart (ECharts)**: phân bố trạng thái (donut, live), OEE trend theo line, production trend (đạt/lỗi), downtime Pareto (cột phút + đường % tích luỹ ở vùng vẽ riêng, vạch 80%). Bộ lọc line và khoảng thời gian 4h/8h/24h nằm trên URL (`?line=LINE-02&range=4h`). Số liệu OEE/production/downtime là **mô phỏng** (`simulated: true`).
- **ECharts**: import theo module (`charts/echarts.ts`), mỗi chart một instance `markRaw`, `setOption` merge có throttle (rAF hoặc 500ms), `ResizeObserver` → `resize()`, `dispose()` khi unmount. Chunk dashboard ~590 kB (gzip ~200 kB) chỉ tải khi vào dashboard.

Machine Detail subscribe `machine:<id>`: KPI cập nhật mỗi giây, bảng telemetry chèn dòng mới lên đầu (tối đa 200), timeline thêm đoạn khi đổi trạng thái.

### Thử các tình huống mạng

```powershell
curl -X POST http://localhost:4000/__ws/drop-all      # header: mất kết nối → trực tuyến, số liệu chạy tiếp
curl -X POST http://localhost:4000/__chaos/on         # trùng/sai thứ tự message, ngắt định kỳ
curl -X PATCH http://localhost:4000/__chaos -H "Content-Type: application/json" -d '{\"enabled\":true,\"ws\":{\"disconnectMode\":\"silent\",\"disconnectEverySec\":5}}'
                                                       # "chết im": ~30s sau client tự phát hiện và reconnect
curl http://localhost:4000/health                      # wsClients: số kết nối (một tab = 1)
```

