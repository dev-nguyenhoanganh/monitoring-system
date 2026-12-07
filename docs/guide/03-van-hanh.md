# 03 – Vận hành

## Kiến trúc khi chạy

```text
Trình duyệt ──HTTP──▶ Vite dev server :5173 ──proxy /api, /ws──▶ mock-server :4000
                                                                  ├─ REST /api/v1/*
                                                                  ├─ WebSocket /ws
                                                                  └─ simulator: telemetry mỗi 1s, đổi trạng thái máy, sinh cảnh báo
```

Một tab trình duyệt dùng đúng **một** kết nối WebSocket cho mọi trang.

## Kiểm tra sức khoẻ

```powershell
curl http://localhost:4000/health
# {"status":"UP","wsClients":1,"chaos":false}
```

`wsClients` là số kết nối WebSocket đang mở; mỗi tab đang đăng nhập là 1. Số này tăng dần khi chuyển trang qua lại là dấu hiệu rò kết nối.

## Chaos mode

Chaos mode giả lập môi trường xấu để kiểm tra app chịu lỗi. Bật khi khởi động bằng `pnpm dev:chaos`, hoặc bật/tắt lúc đang chạy:

```powershell
curl http://localhost:4000/__chaos              # xem cấu hình hiện tại
curl -X POST http://localhost:4000/__chaos/on   # bật với giá trị mặc định
curl -X POST http://localhost:4000/__chaos/off  # tắt
curl -X POST http://localhost:4000/__ws/drop-all  # ngắt mọi WebSocket ngay
```

Đổi từng tham số:

```powershell
# Windows PowerShell 5.1 (curl.exe): phải escape dấu " trong JSON
curl -X PATCH http://localhost:4000/__chaos -H "Content-Type: application/json" -d '{\"enabled\":true,\"ws\":{\"disconnectMode\":\"silent\",\"disconnectEverySec\":20}}'
```

```bash
# bash/zsh, PowerShell 7.3+
curl -X PATCH http://localhost:4000/__chaos -H "Content-Type: application/json" -d '{"enabled":true,"ws":{"disconnectMode":"silent","disconnectEverySec":20}}'
```

| Tham số | Mặc định khi bật | App phải phản ứng thế nào | Cách quan sát |
|---|---|---|---|
| `rest.minLatencyMs` / `maxLatencyMs` | 100 / 1500 | Hiện loading, không đơ | Bảng và nút có spinner |
| `rest.errorRate` | 0.05 | GET tự thử lại 1 lần; lỗi thật thì hiện thông báo | Thỉnh thoảng có thông báo lỗi, bấm Làm mới là được |
| `ws.duplicateRate` | 0.05 | Bỏ message trùng | Số liệu không nhảy hai lần |
| `ws.outOfOrderRate` | 0.05 | Bỏ message có `sequence` cũ | Số liệu không "lùi" |
| `ws.disconnectEverySec` + `disconnectMode: close` | 45 giây | Kết nối lại với backoff, tải lại dữ liệu | Chỉ báo vàng vài giây rồi xanh lại |
| `disconnectMode: silent` | | Phát hiện kết nối "chết im" sau 2 × heartbeat (~30 giây) | Chỉ báo chuyển vàng dù server không đóng socket |
| `sync.failRate` | 0.1 | (Dành cho app mobile, chưa làm) | |
| Token 60 giây (`--chaos` hoặc `TOKEN_TTL_SEC=60`) | | Tự refresh token, chỉ một request refresh dù nhiều request cùng lỗi | Không bị đá về trang đăng nhập |

## Cấu hình

### Mock server (biến môi trường)

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PORT` | `4000` | Cổng mock server |
| `TOKEN_TTL_SEC` | `900` (60 khi `--chaos`) | Thời gian sống access token |
| `REFRESH_TTL_SEC` | `604800` | Thời gian sống refresh token (7 ngày) |
| `MACHINE_COUNT` | `50` | Số máy sinh ra |
| `TELEMETRY_INTERVAL_MS` | `1000` | Chu kỳ telemetry của simulator |
| `HEARTBEAT_INTERVAL_MS` | `15000` | Chu kỳ heartbeat WebSocket |
| `SEED` | `42` | Seed dữ liệu; cùng seed thì cùng dữ liệu |
| `CHAOS` | (tắt) | `on` để bật chaos khi khởi động |
| `LOG_REQUESTS` | (bật) | `off` để tắt log request |

Ví dụ thử token hết hạn nhanh:

```powershell
$env:TOKEN_TTL_SEC=10; pnpm mock    # terminal 1
pnpm web                             # terminal 2
```

### Web (`apps/web/.env.local`, không commit)

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `VITE_API_BASE` | `/api/v1` | Base URL REST mà trình duyệt gọi |
| `VITE_MOCK_TARGET` | `http://localhost:4000` | Đích proxy `/api` và `/ws` của Vite dev server |
| `VITE_WS_URL` | (trống) | URL WebSocket đầy đủ. Trống = `ws(s)://<host trang>/ws` qua proxy |

## Bản demo trên GitHub Pages

Link: https://dev-nguyenhoanganh.github.io/monitoring-system/

Bản demo là build tĩnh của `apps/web` ở chế độ demo (`pnpm build:demo`). Mock backend (REST và realtime) chạy ngay trong tab trình duyệt, nên không cần `mock-server`. Chi tiết kỹ thuật ở mục "Bản demo tĩnh" trong [apps/web/README.md](../../apps/web/README.md).

| Điểm cần biết | Chi tiết |
|---|---|
| Dữ liệu | Giả lập, sinh lại mỗi lần tải trang; thao tác (Start Job, xác nhận Andon…) không được lưu |
| Đăng nhập | Bấm tài khoản demo `admin` / `supervisor` / `operator` (mật khẩu `password`) |
| Địa chỉ trang | Dùng hash, ví dụ `#/dashboard`, để reload không bị 404 trên host tĩnh |
| Không có | Chaos mode; offline sync chỉ có trên bản demo mobile (giả lập mất mạng) |

**Deploy:** workflow `.github/workflows/deploy-pages.yml` tự chạy khi có commit vào `main`. Muốn deploy lại bằng tay: GitHub → Actions → "Deploy demo to GitHub Pages" → Run workflow. Cài đặt cần có (một lần): Settings → Pages → Source = **GitHub Actions**. Nếu để "Deploy from a branch", trang chỉ hiện mã nguồn thay vì app.

**Chạy thử bản demo ở máy:** `pnpm --filter web dev:demo`.

**App mobile:** cùng workflow build thêm app Operator (`pnpm build:demo:mobile`, `VITE_BASE=/<repo>/mobile/`) và đặt vào thư mục `mobile/` của site: https://dev-nguyenhoanganh.github.io/monitoring-system/mobile/. Bản demo mobile có thêm công tắc **Giả lập mất mạng** (tab Tài khoản) để thử offline sync. Chạy thử ở máy: `pnpm mobile:demo`.

## Bản demo trên Firebase Hosting

Cùng bản demo như GitHub Pages, deploy thêm lên Firebase Hosting (project `factory-pulse-demo`, khai báo trong `.firebaserc`):

- Web: https://factory-pulse-demo.web.app/
- App mobile: https://factory-pulse-demo.web.app/mobile/

Khác GitHub Pages ở chỗ site nằm ở root, nên build với `VITE_BASE=/` (web) và `VITE_BASE=/mobile/` (mobile). `firebase.json` phục vụ thư mục `apps/web/dist` (đã chép mobile vào `dist/mobile`).

| Workflow | Khi nào chạy | Kết quả |
|---|---|---|
| `.github/workflows/firebase-hosting-merge.yml` | Push vào `main`, hoặc Run workflow bằng tay | Deploy channel `live` |
| `.github/workflows/firebase-hosting-pull-request.yml` | Mỗi PR từ repo này (không chạy với PR từ fork) | Preview channel riêng, hết hạn sau 7 ngày; bot comment link vào PR |

**Secret cần có:** `FIREBASE_SERVICE_ACCOUNT_FACTORY_PULSE_DEMO` (service account do `firebase init hosting:github` tạo). Nếu bị xóa hoặc hết quyền, chạy lại `firebase init hosting:github` ở máy, hoặc tạo key mới trong Google Cloud Console → IAM → Service Accounts rồi lưu vào GitHub → Settings → Secrets and variables → Actions.

**Deploy bằng tay từ máy** (cần `firebase login`): build như workflow rồi chạy `firebase deploy --only hosting`.

## Xử lý sự cố

| Triệu chứng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| `pnpm dev` báo `EADDRINUSE ... :4000` | Một mock server khác đang chạy | Tắt tiến trình cũ. Web vẫn lên nhưng sẽ nói chuyện với mock cũ |
| Vite báo `Port 5173 is in use, trying another one` | Một web dev server khác đang chạy | Tắt server cũ, hoặc mở đúng cổng Vite in ra. Server cũ có thể là code phiên bản khác |
| Trang đăng nhập báo lỗi mạng | Mock chưa chạy | `curl http://localhost:4000/health`; chạy `pnpm mock` |
| Chỉ báo Realtime đỏ mãi, đếm ngược tăng dần | Mock đã tắt hoặc sai `VITE_MOCK_TARGET` | Khởi động lại mock; app tự kết nối lại |
| Console trình duyệt có lỗi `WebSocket connection ... failed` khi mock tắt | Trình duyệt tự ghi lỗi bắt tay thất bại | Bình thường, hết khi mock chạy lại |
| Bị đưa về trang đăng nhập với thông báo hết phiên | Refresh token hết hạn, hoặc mock vừa restart (refresh token lưu trong bộ nhớ nên mất khi restart) | Đăng nhập lại |
| Badge Andon tăng mãi | Simulator liên tục sinh cảnh báo và không tự đóng | Bình thường với mock; xác nhận/xử lý bớt, hoặc restart mock để về dữ liệu ban đầu |
| Bấm Start báo lỗi `409` | Máy đang chạy Job khác, hoặc Job đã đổi trạng thái | Đọc thông báo; app đã tải lại trạng thái đúng |
| Thẻ Andon trên Dashboard không đổi theo bộ lọc line | Mock tính số Andon cho cả nhà máy | Giới hạn đã biết của mock |
| `pnpm install` lỗi phiên bản Node | Node < 22.13 | Cài Node 22 theo `.nvmrc` |

Khi báo lỗi, gửi kèm: lệnh đã chạy, ảnh màn hình, nội dung console trình duyệt và kết quả `curl http://localhost:4000/health`. Mọi lỗi REST trả về có `traceId`; lỗi 500 được in kèm `traceId` trong log của mock server.
