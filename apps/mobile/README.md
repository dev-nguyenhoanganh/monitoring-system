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
| `src/demo/` | Transport trả lời bằng router của mock-server (bản demo + test) |

## Ghi chú thiết kế

- **Vì sao không dùng Axios như web?** Axios dựa trên XHR/fetch, không có trong runtime App của UniApp. `uni.request` chạy được trên cả H5 và App.
- **Vì sao Vue 3.4 và Vite 5?** `@dcloudio/vite-plugin-uni` ghim đúng phiên bản này; web dùng Vue/Vite mới hơn, hai app độc lập trong workspace.
- **Package không có `"type": "module"`** vì CLI `uni` nạp `vite.config.ts` theo kiểu CommonJS.
- **Scanner** (FR-07): máy quét cứng kiểu keyboard wedge "gõ" mã vào ô đang focus rồi gửi Enter, nên màn Quét mã luôn giữ focus ô nhập. Camera (`uni.scanCode`) chỉ có trên App. Điểm tích hợp SDK của PDA (broadcast intent) là hàm `submit(raw)` trong `pages/scan/scan.vue`: SDK chỉ cần gọi hàm này với nội dung quét được.
- **Nút to, chữ + ký hiệu**: vùng chạm tối thiểu ~56px cho tay đeo găng; trạng thái Job có ký hiệu (▶, ❚❚, ✓) đi kèm màu.

## Chưa làm

- Offline-first: SQLite outbox + đồng bộ (#38).
- Nhận cảnh báo Andon realtime (#39).
- Ký và đóng gói APK.
