# Web Dashboard (`@factory-pulse/web`)

Vue 3 + TypeScript + Vite. Phase 1 trong `docs/learning/ROADMAP.md`: login, phân quyền theo role, layout, Machine List, Machine Detail. Chạy hoàn toàn trên `mock-server`.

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

Dashboard (#6), Andon và Jobs (#7) hiện là trang placeholder.

## Script

| Lệnh (trong `apps/web`, hoặc `pnpm --filter @factory-pulse/web <lệnh>`) | Việc |
|---|---|
| `pnpm dev` | Vite dev server, proxy `/api` và `/ws` tới mock-server |
| `pnpm build` | `vue-tsc --noEmit` rồi `vite build` ra `dist/` |
| `pnpm preview` | Serve thử bản build |
| `pnpm typecheck` | Chỉ type-check |
| `pnpm test` | Vitest (jsdom) |

## Cấu hình

Xem `.env.example`. Muốn đổi thì tạo `.env.local` (không commit).

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `VITE_API_BASE` | `/api/v1` | Base URL REST mà browser gọi |
| `VITE_MOCK_TARGET` | `http://localhost:4000` | Đích proxy của Vite dev server cho `/api` và `/ws` |

## Cấu trúc

```text
src/
  main.ts                 tạo app, gắn Pinia/Router/Element Plus, nối AuthBridge cho http client
  app/                    App.vue, AppLayout.vue (header + sidebar), menu.ts (lọc menu theo role)
  router/                 index.ts (routes + guard), access.ts (logic phân quyền thuần, có test)
  stores/auth.ts          Pinia setup store: token, user, login/logout, persist localStorage
  services/
    http-client.ts        Axios factory: Bearer, single-flight refresh, retry GET, chuẩn hoá lỗi
    http.ts               instance dùng trong app
    errors.ts             AppError (shape ApiError + HTTP status)
    device.ts             deviceId `WEB-<uuid>` gửi khi login
    api/                  auth, machines, jobs
  features/
    auth/                 LoginView
    machines/             MachineListView, MachineDetailView, StatusTimeline, list-query.ts, timeline.ts
    dashboard/            placeholder cho #6
    errors/               403, 404
  components/             MachineStatusTag, ComingSoon
  composables/            useDebounceFn
  styles/                 tokens + global SCSS
  utils/                  storage (localStorage an toàn), format
```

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
- Chỉ **Operator** thấy nút Start / Pause / Resume / Stop; nút bật theo state machine FR-06 (`features/jobs/job-actions.ts`, mirror `mock-server/src/domain/job-state.ts`). Pause bắt buộc chọn lý do (`GET /downtime-reasons`), Stop phải xác nhận.
- Mỗi thao tác gửi `eventId` UUID mới + `timestamp`; nút bị khoá khi request đang bay (chống double-submit). Lỗi `409` → hiện message server và tải lại Job/alert.
- Dữ liệu nằm trong Pinia store `stores/andon.ts`, `stores/jobs.ts`. Tạm thời tự làm mới bằng REST mỗi 10 giây khi tab đang hiển thị (`composables/usePolling.ts`). Khi nối WebSocket: `ANDON_ALERT_*` → `useAndonStore().upsertAlert(alert)`, `JOB_STATUS_CHANGED` → `useJobsStore().upsertJob(job)`; sau reconnect gọi `reload({ silent: true })`.
