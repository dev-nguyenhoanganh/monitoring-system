# 04 – App mobile cho Operator

App mobile (`apps/mobile`, UniApp) dành riêng cho role **OPERATOR** đứng ở máy: xem Job của mình, Start / Pause / Resume / Stop, quét mã máy hoặc mã Job, làm việc khi mất mạng và nhận cảnh báo Andon. Supervisor và Admin dùng web dashboard ([02 – Thao tác theo role](02-thao-tac-theo-role.md)).

Xem nhanh không cần cài: mở **https://dev-nguyenhoanganh.github.io/monitoring-system/mobile/** trên điện thoại (hoặc bật chế độ mobile trong DevTools) và bấm tài khoản demo `operator`.

## Chạy

| Cách | Lệnh | Ghi chú |
|---|---|---|
| H5 + mock server thật | `pnpm mock` (terminal 1), `pnpm mobile` (terminal 2) | Mở URL Vite in ra (mặc định `http://localhost:5175`), bật chế độ mobile trong DevTools |
| Bản demo, không cần server | `pnpm mobile:demo` | Mock chạy ngay trong trang; có công tắc giả lập mất mạng |
| Build demo tĩnh | `pnpm build:demo:mobile` | Kết quả ở `apps/mobile/dist/build/h5`; GitHub Pages dùng bản này |
| App Android | `VITE_API_ORIGIN=http://<IP LAN của máy chạy mock>:4000 pnpm --filter @factory-pulse/mobile build:app` | Mở HBuilderX → Import `apps/mobile/dist/build/app` → Run trên thiết bị (bật USB debugging) |

App Android không có proxy như H5 nên phải chỉ rõ địa chỉ mock bằng `VITE_API_ORIGIN`, và điện thoại phải cùng mạng với máy tính.

> **Chưa kiểm chứng:** app chưa được chạy trên thiết bị Android thật. Các phần chỉ có trên App (SQLite `plus.sqlite`, camera `uni.scanCode`, rung, `SocketTask`) mới được kiểm bằng test và bản H5.

## Đăng nhập

![Đăng nhập trên mobile](images/m01-login.png)

Tài khoản `operator` / `password`. Tài khoản `supervisor` và `admin` bị từ chối vì app chỉ dành cho Operator. Phiên đăng nhập được nhớ, mở lại app không cần đăng nhập lại.

Thanh tab dưới cùng có 4 mục: **Job**, **Cảnh báo**, **Quét mã**, **Tài khoản**.

## Job của tôi

![Danh sách Job](images/m02-jobs.png)

- Ba bộ lọc: **Đang làm** (RUNNING, PAUSED), **Chờ làm** (PENDING), **Đã xong**. Số bên cạnh là số Job.
- Mỗi thẻ có mã Job, sản phẩm, máy, tiến độ. Trạng thái có cả ký hiệu (▶, ❚❚, ✓) và chữ, không chỉ dựa vào màu.
- Kéo xuống để tải lại.

### Thao tác trên Job

| Chi tiết Job | Chọn lý do tạm dừng | Kết thúc |
|---|---|---|
| ![Chi tiết Job](images/m03-job-detail.png) | ![Lý do tạm dừng](images/m04-pause-reason.png) | ![Kết thúc Job](images/m05-stop.png) |

- Nút chỉ hiện thao tác hợp lệ với trạng thái hiện tại (cùng state machine với web): PENDING → **Bắt đầu**; RUNNING → **Tạm dừng** / **Kết thúc**; PAUSED → **Tiếp tục** / **Kết thúc**.
- **Tạm dừng** bắt buộc chọn lý do (thiếu vật tư, hỏng máy…).
- **Kết thúc** cho nhập số lượng thực tế; để trống nếu giữ nguyên. Số âm hoặc không hợp lệ bị chặn ngay trên form.
- Mỗi máy chỉ chạy một Job tại một thời điểm; app chặn Start thứ hai trước khi gửi lên server.
- Nút to (vùng chạm khoảng 56px) để thao tác được khi đeo găng.

## Quét mã

![Quét mã](images/m06-scan.png)

- Máy quét cứng (PDA kiểu keyboard wedge) "gõ" mã vào ô nhập rồi gửi Enter, nên màn này luôn giữ con trỏ trong ô. Cũng có thể gõ tay rồi bấm **Mở**.
- Mã máy (`MCH-002`) mở trang máy; mã Job (`JOB-001`) mở chi tiết Job; QR JSON của máy cũng đọc được.
- Mã sai hoặc máy không được giao cho bạn sẽ báo lỗi ngay dưới ô nhập và trong mục "Vừa quét". Quét trùng một mã trong thời gian ngắn bị bỏ qua.
- Trên App có thêm nút camera (`uni.scanCode`). Bản demo có các nút "Thử nhanh".

![Trang máy](images/m07-machine.png)

Trang máy cho thấy trạng thái máy và các Job của máy đó.

## Làm việc khi mất mạng (offline-first)

Mọi thao tác Job được ghi vào hàng đợi trên máy (outbox) trước, rồi mới gửi lên server. Vì vậy Operator thao tác được cả khi mất mạng; khi có mạng lại, app tự gửi theo đúng thứ tự.

| Bật giả lập mất mạng (demo) | Thao tác khi offline | Màn Đồng bộ khi offline | Sau khi có mạng lại |
|---|---|---|---|
| ![Tài khoản](images/m08-account-offline.png) | ![Kết thúc offline](images/m09-detail-offline.png) | ![Đồng bộ offline](images/m10-sync-offline.png) | ![Đồng bộ online](images/m11-sync-online.png) |

- Thanh đồng bộ trên các trang cho biết số thao tác đang chờ gửi. Bấm vào để mở màn **Đồng bộ**.
- Màn Đồng bộ đếm: **Chờ gửi**, **Lỗi**, **Xung đột**, **Đã đồng bộ**, và liệt kê từng thao tác trên máy này.
- **Xung đột** (CONFLICT): Job đã bị đổi ở nơi khác (ví dụ trên web). App giữ lại thao tác để xem lý do và tải trạng thái mới nhất của Job từ server.
- **Lỗi** có thể thử lại (mất mạng, server 5xx, quá tải 429, timeout 408) được tự gửi lại với thời gian chờ tăng dần (2 giây đến 60 giây). Lỗi dữ liệu hoặc quyền thì chờ bạn xem và bấm **Thử lại lỗi**; trong lúc đó các thao tác sau của cùng Job phải chờ.
- Server chống trùng theo mã sự kiện, nên gửi lại sau khi tắt app giữa chừng không tạo thao tác trùng.
- Trên bản demo: tab **Tài khoản** → bật **Giả lập mất mạng**. Tải lại trang demo sẽ tạo lại dữ liệu server giả lập.

## Cảnh báo Andon

| Banner khi có cảnh báo mới | Tab Cảnh báo |
|---|---|
| ![Banner cảnh báo](images/m12-banner.png) | ![Danh sách cảnh báo](images/m13-alerts.png) |

- App nhận cảnh báo realtime (WebSocket) của **các máy được giao cho bạn**. Máy khác không hiện.
- Cảnh báo mới hiện **banner** trên đầu trang (tự ẩn sau 8 giây, bấm để mở tab Cảnh báo; khi đang ở tab Cảnh báo thì không hiện banner vì cảnh báo mới đã nằm đầu danh sách), tăng **badge** ở tab Cảnh báo, và **rung** trên App (NGHIÊM TRỌNG rung dài).
- Mức NGHIÊM TRỌNG nhận ra được kể cả khi không phân biệt màu: ký hiệu ‼, chữ in hoa, viền đôi, banner sọc.
- Tab Cảnh báo liệt kê cảnh báo còn hiệu lực: chưa xử lý lên đầu, nghiêm trọng trước. Mở tab này thì badge về 0.
- Mất kết nối rồi kết nối lại: app tải lại danh sách và báo cả cảnh báo mới phát sinh trong lúc mất kết nối.
- Operator chỉ xem. **Tiếp nhận** và **xử lý** cảnh báo do Supervisor làm trên web dashboard.

## Xử lý sự cố

| Triệu chứng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Đăng nhập báo lỗi mạng (H5) | Mock chưa chạy | `pnpm mock`, kiểm tra `curl http://localhost:4000/health` |
| App Android không đăng nhập được | Sai `VITE_API_ORIGIN` hoặc điện thoại khác mạng | Dùng IP LAN của máy chạy mock, build lại `build:app` |
| `supervisor` bị từ chối | App chỉ dành cho Operator | Dùng web dashboard |
| Thanh đồng bộ báo còn thao tác chờ mãi | Đang offline, hoặc event đầu của Job bị lỗi không tự thử lại | Mở màn Đồng bộ, đọc lý do, bấm **Thử lại lỗi** |
| Không thấy cảnh báo nào | Mock chưa sinh cảnh báo cho máy của bạn (khoảng 30–60 giây), hoặc mất kết nối realtime | Chờ thêm; xem trạng thái kết nối ở đầu tab Cảnh báo |
| Bản demo mất dữ liệu sau khi tải lại trang | Mock chạy trong bộ nhớ trang | Bình thường với bản demo |

Chi tiết kỹ thuật (kiến trúc outbox, cấu trúc thư mục, giới hạn đã biết): [apps/mobile/README.md](../../apps/mobile/README.md).
