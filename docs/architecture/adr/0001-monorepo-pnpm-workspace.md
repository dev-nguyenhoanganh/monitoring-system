# ADR-0001: Monorepo với pnpm workspace

- Trạng thái: Đề xuất (chờ review)
- Ngày: 2026-12-04

## Bối cảnh

FactoryPulse có 3 client của cùng một API: `apps/web` (Vue 3), `apps/mobile` (UniApp) và `mock-server` (thay cho backend ở Phase 0–4).
Cả ba cần dùng chung kiểu dữ liệu REST, WebSocket và sync. Nếu mỗi app tự khai báo type, contract sẽ lệch nhau mà không ai phát hiện cho tới lúc chạy.

## Quyết định

- Một repo, quản lý bằng **pnpm workspace** (`pnpm-workspace.yaml`): `apps/*`, `packages/*`, `mock-server`, `simulator/*`.
- `packages/contracts` là **nguồn sự thật duy nhất** cho API. Các package khác phụ thuộc bằng `"@factory-pulse/contracts": "workspace:*"`.
- `contracts` export thẳng file `.ts` (không build). Vite, tsx và Vitest đều đọc được TS trực tiếp, nên bỏ được một bước build và watch.
- `backend/` (Java) nằm cùng repo nhưng không thuộc workspace Node. Nó theo contract bằng review, không import trực tiếp.
- `tsconfig.base.json` ở root giữ các tuỳ chọn strict chung (`strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`).

## Hệ quả

- Đổi contract → `pnpm typecheck` ở root báo lỗi ở mọi nơi dùng sai, ngay lúc dev.
- Nếu sau này cần publish `contracts` ra ngoài (ví dụ cho một repo khác), phải thêm bước build (`tsc` hoặc `tsup`) và đổi `exports` sang `dist/`.
- UniApp build bằng HBuilderX có thể không resolve được `workspace:*`; nếu gặp ở Phase 3, cân nhắc build `contracts` ra JS hoặc dùng path alias. Ghi lại quyết định đó ở ADR mới.

## Phương án đã cân nhắc

- **Polyrepo**: tách repo cho từng app. Bị loại vì phải publish contract qua npm registry cho mỗi lần đổi, quá nặng cho dự án học.
- **npm/yarn workspaces**: dùng được, nhưng pnpm nhanh hơn, tiết kiệm ổ đĩa và chặn phantom dependency (package dùng thư viện mà không khai báo).
- **Nx / Turborepo**: hữu ích khi có nhiều package và cần cache build. Hiện chưa cần, có thể thêm sau mà không đổi cấu trúc.
