# Hướng dẫn thao tác và vận hành FactoryPulse

Bộ tài liệu này dành cho người chạy thử và vận hành FactoryPulse ở giai đoạn frontend-first: web dashboard (`apps/web`) chạy trên mock server (`mock-server`), chưa cần Docker hay backend Spring Boot.

| Tài liệu | Nội dung |
|---|---|
| [01 – Cài đặt và chạy](01-cai-dat-va-chay.md) | Yêu cầu, cài đặt, các lệnh chạy, kiểm tra app đã lên |
| [02 – Thao tác theo role](02-thao-tac-theo-role.md) | Từng màn hình: Dashboard, Máy móc, Andon, Jobs; ai được làm gì |
| [03 – Vận hành](03-van-hanh.md) | Chaos mode, cấu hình, kiểm tra sức khoẻ, bản demo GitHub Pages, xử lý sự cố |

Muốn xem nhanh mà không cài đặt: mở **bản demo** tại https://dev-nguyenhoanganh.github.io/monitoring-system/ và bấm một tài khoản demo ở trang đăng nhập.

## Tóm tắt nhanh

```powershell
corepack enable
pnpm install
pnpm dev
```

Mở http://localhost:5173, đăng nhập `supervisor` / `password`.

## Phạm vi hiện tại

| Đã có | Chưa có |
|---|---|
| Đăng nhập, phân quyền 3 role, tự refresh token | App mobile UniApp và offline sync phía client (`apps/mobile`) |
| Dashboard realtime: KPI, lưới 50 máy, 6 biểu đồ ECharts (gồm Machine Status Timeline, Production Waterfall) | Backend Spring Boot, MQTT, MySQL (Phase 5) |
| Danh sách và chi tiết máy (chi tiết cập nhật realtime) | |
| Andon: xác nhận, xử lý, badge và notification realtime | |
| Jobs: Start / Pause / Resume / Stop theo state machine, cập nhật realtime | |

Tài liệu liên quan: đặc tả [FactoryPulse-SRS.md](../FactoryPulse-SRS.md), quyết định kiến trúc trong [docs/architecture/adr](../architecture/adr), chi tiết kỹ thuật web trong [apps/web/README.md](../../apps/web/README.md), mock server trong [mock-server/README.md](../../mock-server/README.md).
