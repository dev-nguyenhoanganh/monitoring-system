# 01 – Cài đặt và chạy

## Yêu cầu

| Thành phần | Phiên bản | Ghi chú |
|---|---|---|
| Node.js | 22 (≥ 22.13) | Xem `.nvmrc`. Dùng `nvm use` hoặc `fnm use` nếu có |
| pnpm | 10 | Bật qua `corepack enable`, không cần cài riêng |
| Trình duyệt | Chrome, Edge, Firefox bản mới | |

Không cần Docker, database hay tài khoản cloud cho giai đoạn này.

## Cài đặt

Từ thư mục gốc repo:

```powershell
corepack enable
pnpm install
```

`pnpm install` cài dependency cho cả workspace (`packages/contracts`, `packages/realtime`, `mock-server`, `apps/web`, `apps/mobile`).

## Chạy

| Lệnh | Chạy gì | Khi nào dùng |
|---|---|---|
| `pnpm dev` | Mock server `:4000` + web `:5173` | Dùng hằng ngày |
| `pnpm dev:chaos` | Như trên, mock bật chaos mode và token chỉ sống 60 giây | Thử khả năng chịu lỗi (xem [03 – Vận hành](03-van-hanh.md#chaos-mode)) |
| `pnpm mock` / `pnpm mock:chaos` | Chỉ mock server | Gọi API bằng curl/Postman |
| `pnpm web` | Chỉ web | Mock đã chạy ở terminal khác |
| `pnpm mobile` | App mobile (H5) `:5175` | Mock đã chạy ở terminal khác; xem [04 – App mobile](04-app-mobile-operator.md) |
| `pnpm mobile:demo` | App mobile với mock chạy trong trang | Xem nhanh app Operator, không cần mock server |

Sau khi `pnpm dev` báo `Local: http://localhost:5173/`, mở địa chỉ đó trên trình duyệt.

## Đăng nhập

![Trang đăng nhập](images/01-login.png)

Mọi tài khoản demo dùng password `password`. Bấm vào một dòng trong khung "Tài khoản demo" để điền sẵn.

| Username | Role | Trang đầu tiên | Thấy gì |
|---|---|---|---|
| `admin` | ADMIN | Dashboard | Toàn quyền xem |
| `supervisor` | SUPERVISOR | Dashboard | 50 máy, Dashboard, Andon, Jobs (chỉ xem Job) |
| `operator` | OPERATOR | Máy móc | 10 máy `MCH-001` … `MCH-010` và Job của chúng; được thao tác Job |

## Kiểm tra app đã chạy đúng

1. `curl http://localhost:4000/health` trả `{"status":"UP", ...}`.
2. Sau khi đăng nhập, góc trên bên phải có chấm xanh **Realtime: trực tuyến**.
3. Trên Dashboard, các ô máy đổi số liệu khoảng mỗi giây.

## Kiểm tra code

Chạy trước khi mở Pull Request (CI chạy lại các bước này):

```powershell
pnpm typecheck
pnpm test
pnpm build
pnpm lint
pnpm spell
```

## Dữ liệu

Mock server giữ dữ liệu trong bộ nhớ, sinh từ seed cố định (`SEED=42`): 50 máy, 3 user, 30 Job, vài cảnh báo ban đầu. **Tắt mock là mất mọi thay đổi**; chạy lại là về đúng dữ liệu ban đầu. Đây là cách nhanh nhất để "reset" khi thử nghiệm.
