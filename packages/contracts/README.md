# @factory-pulse/contracts

Shared TypeScript types (REST DTOs, WebSocket envelope, sync events) used by `apps/web`, `apps/mobile` and `mock-server`.
This is the single source of truth the Spring Boot backend must follow in Phase 5.

> **Trạng thái: bản nháp do AI viết, chờ bạn review.** Theo ROADMAP, thiết kế contract là kỹ năng bạn tự luyện.
> Hãy đọc, sửa hoặc viết lại từng file; mock server sẽ báo lỗi type ngay khi contract đổi (`pnpm typecheck`).

| File | Nội dung | SRS |
|---|---|---|
| `common.ts` | `ApiError`, `Page<T>`, query phân trang và khoảng thời gian | 8.4 |
| `auth.ts` | Login, refresh (rotation), `UserProfile`, JWT claims | FR-01 |
| `machine.ts` | `Machine`, `MachineStatus`, `MachineTelemetry`, timeline | FR-02, FR-04 |
| `job.ts` | `Job`, `JobStatus`, `JobAction`, `JobActionRequest` | FR-06 |
| `andon.ts` | `AndonAlert`, type, severity, status | FR-09 |
| `dashboard.ts` | Summary, OEE, production, downtime | FR-03, FR-10 |
| `sync.ts` | `SyncEvent`, batch request/response, kết quả từng event | FR-08 |
| `ws.ts` | `WsEnvelope`, kênh, message server ↔ client | FR-05, ADR-0002 |

Những điểm nên tự hỏi khi review:

- `ServerMessage` là discriminated union: `switch (msg.type)` sẽ tự thu hẹp kiểu `payload`. Giống reducer action trong Redux Toolkit.
- `SyncEventResult` có 3 nhánh. Client phải xử lý cả `CONFLICT` lẫn `FAILED` (`retryable`), không được bỏ qua.
- `ApiError.code` là để code rẽ nhánh (ví dụ `TOKEN_EXPIRED` → refresh), còn `message` để hiển thị.
