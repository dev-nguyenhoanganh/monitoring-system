# Mobile App – FactoryPulse Operator (UniApp + Vue 3 + TS)

App cho **Operator** trên PDA / tablet Android (SRS mục 3.2, FR-06, FR-07). Supervisor và Admin dùng web dashboard (`apps/web`).

## Chạy

```bash
# Từ thư mục gốc repo
pnpm install

# Cách 1: H5 + mock-server thật (2 terminal)
pnpm mock          # mock-server :4000
pnpm mobile        # H5 dev server, mở URL in ra (mặc định :5175), bật chế độ mobile trong DevTools

# Cách 2: bản demo, không cần server (mock chạy ngay trong app)
pnpm mobile:demo
```

Bản demo đã deploy: https://dev-nguyenhoanganh.github.io/monitoring-system/mobile/ (workflow `deploy-pages.yml` build bằng `pnpm build:demo:mobile` với `VITE_BASE=/monitoring-system/mobile/`).

Tài khoản: `operator` / `password`. Tài khoản `supervisor`, `admin` bị từ chối vì app chỉ dành cho Operator.

### Chạy trên điện thoại Android

1. `VITE_API_ORIGIN=http://<IP máy chạy mock trong LAN>:4000 pnpm --filter @factory-pulse/mobile build:app`
2. Mở HBuilderX → Import thư mục `apps/mobile/dist/build/app` → Run → chạy trên thiết bị (cần bật USB debugging).

App không có proxy như H5 nên phải chỉ rõ địa chỉ mock-server bằng `VITE_API_ORIGIN`; điện thoại và máy tính phải cùng mạng.

## Scripts

| Script | Việc làm |
|---|---|
| `dev` / `build` | H5 (gọi `/api/v1` qua proxy của Vite) |
| `dev:demo` / `build:demo` | H5 với mock-server chạy trong app |
| `dev:app` / `build:app` | Bundle cho App (Android), mở bằng HBuilderX |
| `typecheck` | `vue-tsc --noEmit` |
| `test` | Vitest: logic thuần + API chạy với mock-server core |

## Cấu trúc

| Path | Nội dung |
|---|---|
| `src/pages.json`, `src/manifest.json` | Khai báo trang, tabBar, quyền Android (camera, rung, mạng) |
| `src/services/transport.ts` | `uni.request` bọc thành một hàm thuần → thay được bằng mock trong test/demo |
| `src/services/http.ts` | Gắn token, refresh single-flight khi `TOKEN_EXPIRED`, retry GET, chuẩn hoá lỗi |
| `src/services/api.ts` | Endpoint mobile dùng, type từ `@factory-pulse/contracts` |
| `src/stores/` | Pinia: `session` (đăng nhập, lưu token), `jobs` (Job của tôi, thao tác) |
| `src/features/jobs/job-actions.ts` | Thao tác hợp lệ theo state machine dùng chung `nextJobStatus` |
| `src/features/scanner/` | Parse QR / mã thô, chống quét trùng, tra mã → màn hình |
| `src/demo/` | Transport trả lời bằng router của mock-server (bản demo + test); công tắc giả lập mất mạng |
| `src/offline/` | Offline-first (FR-08): `LocalStore` (SQLite trên App, JSON storage trên H5), `SyncEngine` (outbox + sync worker) |
| `src/pages/sync/` | Màn Đồng bộ: số event chờ / lỗi / xung đột, lý do, nút thử lại |

## Ghi chú thiết kế

- **Vì sao không dùng Axios như web?** Axios dựa trên XHR/fetch, không có trong runtime App của UniApp. `uni.request` chạy được trên cả H5 và App.
- **Vì sao Vue 3.4 và Vite 5?** `@dcloudio/vite-plugin-uni` ghim đúng phiên bản này; web dùng Vue/Vite mới hơn, hai app độc lập trong workspace.
- **Package không có `"type": "module"`** vì CLI `uni` nạp `vite.config.ts` theo kiểu CommonJS.
- **Scanner** (FR-07): máy quét cứng kiểu keyboard wedge "gõ" mã vào ô đang focus rồi gửi Enter, nên màn Quét mã luôn giữ focus ô nhập. Camera (`uni.scanCode`) chỉ có trên App. Điểm tích hợp SDK của PDA (broadcast intent) là hàm `submit(raw)` trong `pages/scan/scan.vue`: SDK chỉ cần gọi hàm này với nội dung quét được.
- **Nút to, chữ + ký hiệu**: vùng chạm tối thiểu ~56px cho tay đeo găng; trạng thái Job có ký hiệu (▶, ❚❚, ✓) đi kèm màu.

## Offline-first (FR-08)

```text
Bấm thao tác ─► validate local (state machine dùng chung + 1 máy chỉ 1 Job RUNNING)
             ─► 1 transaction: local_jobs + local_job_events + sync_queue (PENDING)   ← outbox
             ─► UI đổi ngay ─► SyncEngine.syncNow() (nếu có mạng)
SyncEngine: lấy event theo (jobId, sequence) ─► SYNCING ─► POST /sync/events ─► từng kết quả:
             SYNCED │ CONFLICT (giữ lại + tải Job từ server) │ FAILED (retryable → backoff 2s…60s)
Mở lại app: SYNCING → PENDING rồi gửi lại (server idempotent theo eventId → không tạo thao tác trùng)
```

- **Mọi thao tác đi qua outbox, kể cả khi online**: chỉ một đường đi nên không thể sai thứ tự giữa thao tác online và offline.
- **Dọn outbox**: sau mỗi lượt sync chỉ giữ 100 event SYNCED mới nhất.
- **Thứ tự trong stream**: chỉ gửi đoạn đầu liên tục các event chưa xong của mỗi Job; event đầu đang chờ backoff thì cả stream chờ.
- **Lưu trữ**: App dùng `plus.sqlite` (5 bảng theo SRS). H5 không có SQLite nên dùng một document JSON trong storage, cùng interface `LocalStore`; cả hai chạy chung một bộ test (SQLite test bằng `node:sqlite`).
- **Thử offline trên bản demo**: tab Tài khoản → bật "Giả lập mất mạng". Bản demo giữ mock-server trong bộ nhớ tab, nên **tải lại trang sẽ seed lại dữ liệu server**; kịch bản "khởi động lại app" của FR-08 được kiểm bằng test tự động (`src/offline/fr08.spec.ts`).
- Mở rộng trên App: `plus-sqlite-driver.ts` chưa chạy trên thiết bị thật (chưa có thiết bị); câu SQL giống hệt bản đã test bằng `node:sqlite`.

## Cảnh báo Andon (#39)

- `realtime/uni-socket.ts` bọc `uni.connectSocket` thành socket cho `RealtimeClient` của `@factory-pulse/realtime` (dùng chung với web): reconnect, heartbeat, dedupe giống web.
- Store `andon` subscribe kênh `factory:{id}`; server chỉ gửi cảnh báo của máy Operator được giao, client lọc thêm một lần (không có danh sách máy thì không nhận gì).
- Cảnh báo mới: banner trên mọi trang trừ tab Cảnh báo (tự ẩn sau 8 giây), badge ở tab "Cảnh báo", rung trên App (CRITICAL rung dài). Cảnh báo lỡ lúc mất kết nối được báo khi kết nối lại (snapshot REST sau resync).
- CRITICAL phân biệt không chỉ bằng màu: ký hiệu ‼, nhãn in hoa, viền đôi, banner sọc.

## Giới hạn đã biết (TBD)

- Token lưu dạng plaintext trong storage của UniApp. Bản thật nên dùng secure storage của Android (Keystore).
- Quét mã Job chưa có trong danh sách sẽ gọi `GET /jobs/{code}`: đúng với mock (id = code). Backend thật cần endpoint tìm theo code.
- Event FAILED không retry (lỗi dữ liệu/quyền) chặn các thao tác sau của cùng Job cho tới khi được xem và bấm "Thử lại lỗi"; chưa có luồng huỷ event lỗi.

## Chưa làm

- Ký và đóng gói APK.
