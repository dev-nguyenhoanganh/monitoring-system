# FactoryPulse – Learning Roadmap (Frontend-first)

> Mục tiêu: dùng FactoryPulse (xem `docs/FactoryPulse-SRS.md`) để lấp các khoảng trống **frontend** so với JD theo kiểu vừa học vừa làm. Backend chỉ làm ở mức đủ để **đọc, review và tự debug** (đúng yêu cầu JD), đẩy về cuối lộ trình.

---

## 1. Gap analysis (JD ↔ kinh nghiệm hiện tại)

| # | Yêu cầu JD | Hiện tại | Mức gap | Ưu tiên | Phase |
|---|---|---|---|---|---|
| 1 | 3+ năm Vue 2/3 production | React production, chưa Vue | **Cao** | P0 | 1, 2, 4 |
| 2 | Đã phát hành app UniApp | Android native + Electron | **Cao** | P0 | 3, 6 |
| 3 | ECharts + realtime WebSocket/SSE | Chart.js/ApexCharts, WS tự học | Trung bình | P1 | 2 |
| 4 | Offline / đồng bộ dữ liệu mobile | Có ý tưởng (SQLite event log) | Trung bình | P1 | 3 |
| 5 | REST, JWT, đọc Java để tự debug | Có REST/JWT, tiếp xúc Spring | Thấp | P2 | 5 (AI viết, bạn review) |
| 6 | Code review + AI coding agent | Đã build skill, dùng thực tế | Thấp | – | Phương pháp xuyên suốt |
| 7 | Con mắt UX | Figma/XD, team mock | Thấp | – | Bài tập UX mỗi phase |

**Phân bổ thời gian:** ~85% frontend (Vue, UniApp, ECharts, realtime, offline), ~15% tích hợp backend thật + đóng gói.

---

## 2. Chiến lược: Contract-first + Mock server

Để không bị backend chặn, frontend chạy trên **API contract + mock server** ngay từ ngày đầu:

```text
packages/contracts   ← TypeScript types: DTO REST, WS envelope, sync event (nguồn sự thật duy nhất)
        │
        ├── apps/web       (Vue 3)
        ├── apps/mobile    (UniApp)
        └── mock-server    (Node + TS: REST + WebSocket + sync, có "chaos mode")
                                   ↓ Phase 5 thay bằng
                           backend  (Spring Boot, AI generate theo contract)
```

**Vì sao mock server Node, không dùng MSW?** MSW chạy trong Service Worker của trình duyệt → không dùng được trong runtime App của UniApp. Một mock server dùng chung cho cả web và mobile, và giả lập được WebSocket + lỗi mạng.

**Chaos mode của mock server** (đây là phần giúp frontend học được nhiều nhất):
- REST: delay ngẫu nhiên, 401 khi token hết hạn (TTL ngắn, ví dụ 60s), 500 theo tỉ lệ.
- WS: bơm message trùng, message đến trễ/sai thứ tự (`sequence` cũ hơn), cắt kết nối ngẫu nhiên, ngừng heartbeat.
- Sync: idempotent theo `eventId`, trả `CONFLICT` / `FAILED` theo kịch bản, xử lý thành công một phần batch.

Mock server do **AI generate**, bạn review – nó là công cụ, không phải trọng tâm học.

---

## 3. Nguyên tắc làm việc với AI agent

| Loại code | Ai viết | Vì sao |
|---|---|---|
| Vue components, composables, Pinia store | **Bạn viết trước**, AI review | Gap P0 – phải tự gõ để tạo phản xạ |
| UniApp pages, SQLite, sync queue | **Bạn viết trước**, AI review | Gap P0/P1 |
| ECharts realtime, WebSocket client | **Bạn viết trước**, AI review | Gap P1 |
| `packages/contracts` | Bạn viết, AI góp ý | Thiết kế API là kỹ năng frontend lead |
| Mock server, Spring Boot, Docker, CI | AI generate, **bạn review & giải thích lại được** | Không phải trọng tâm |

Khi nhờ review, hỏi thêm: *"Cách idiomatic Vue 3 là gì? Khác React ở đâu?"*. Ghi quyết định vào `docs/architecture/adr/`.

---

## 4. Lộ trình (~12 tuần, 10–12 giờ/tuần)

### Phase 0 – Workspace + Contract + Mock (3–4 ngày)
- [x] pnpm workspace: `apps/*`, `packages/*`, `mock-server`.
- [x] `packages/contracts`: `auth.ts`, `machine.ts`, `job.ts`, `andon.ts`, `ws.ts` (envelope `{type, id, ts, payload}`), `sync.ts`. _(bản nháp AI viết, chờ bạn review)_
- [x] Mock server: seed 50 máy, 3 user (admin/supervisor/operator), REST theo SRS mục 7, WS phát telemetry.
- [x] ADR-0001 (monorepo), ADR-0002 (WS protocol: raw WS + JSON envelope thay vì STOMP – vì UniApp không có STOMP client sẵn).

### Phase 1 – Vue 3 Web nền tảng (2.5 tuần) · *Gap 1*
- Vite + Vue 3 + TS + Pinia + Vue Router + Axios + SCSS + Vitest.
- Login, route guard theo role, layout, Machine List (search, filter theo line), Machine Detail.
- Axios interceptor: **single-flight refresh** (nhiều request 401 cùng lúc chỉ refresh 1 lần, các request còn lại chờ rồi retry).
- **React → Vue cần nắm:**

  | React | Vue 3 | Bẫy thường gặp |
  |---|---|---|
  | `useState` | `ref` / `reactive` | Destructure `reactive`/store → mất reactivity (`toRefs`/`storeToRefs`) |
  | `useMemo` | `computed` | computed phải pure |
  | `useEffect` | `watch` / `watchEffect` / `onMounted` | Cleanup bằng `onUnmounted` / `onWatcherCleanup` |
  | Custom hook | Composable `useXxx` | Hiểu khi nào composable phải gọi trong `setup` |
  | Context / Redux | `provide/inject` / Pinia | Pinia setup store ≈ composable toàn cục |
  | `children` / render props | Slots / scoped slots | |
  | Controlled input | `v-model` / `defineModel` | |
  | `React.memo` | Reactivity fine-grained sẵn | Data lớn → `shallowRef`; instance ngoài (ECharts) → `markRaw` |
  | `key` trong list | `:key` trong `v-for` | Không dùng index làm key khi list thay đổi |

- **Thêm:** đọc qua Vue 2 Options API (`data/methods/computed/watch`, mixins) đủ để maintain code cũ – JD ghi "Vue 2 và/hoặc Vue 3".
- ✅ Done khi: login 3 role, refresh token trong suốt khi mock TTL = 60s, có unit test cho store + composable.

### Phase 2 – Realtime + ECharts Dashboard (2.5 tuần) · *Gap 3*
- Composable `useRealtime()`:
  - Reconnect exponential backoff + jitter (1s → 30s), heartbeat, timeout phát hiện "chết im".
  - Sau reconnect: gọi REST lấy snapshot rồi mới áp dụng message mới (resync).
  - Dedupe theo `id`, bỏ message có `sequence` cũ hơn state hiện tại.
  - Một connection dùng chung cho cả app (không mỗi component một socket); subscription đếm tham chiếu, tự hủy khi unmount.
- Store máy: `Map<machineId, MachineState>` + cập nhật theo từng máy → chỉ card liên quan re-render.
- ECharts: 1 instance / chart (`markRaw`), `setOption` incremental, gom message theo throttle ~500ms / `requestAnimationFrame`, `dispose()` khi unmount, `ResizeObserver`. Thử `vue-echarts` sau khi đã tự làm bằng tay.
- Widgets + charts theo FR-03 (OEE trend, production trend, status timeline, downtime Pareto).
- **Đo:** Vue DevTools (component re-render), Chrome Performance, Memory heap snapshot.
- ✅ Done khi: 50 máy realtime ở chaos mode, 10 lần vào/ra dashboard heap không tăng, tắt/bật mock server tự phục hồi.

### Phase 3 – UniApp Mobile + Offline sync (3.5 tuần) · *Gap 2, 4*
- **Tuần 1 – làm quen:** `pages.json`, `uni.*` APIs, `rpx`, lifecycle `onLoad/onShow/onHide`, conditional compilation `#ifdef APP-PLUS`, `uni.request` thay Axios (hoặc adapter), `uni.connectSocket`. Chạy trên máy Android thật qua HBuilderX.
- **Tuần 2 – Job flow:** login, Job list, Start / Pause (có lý do) / Resume / Stop, state machine Job ở client, scanner (camera `uni.scanCode` + hardware scanner kiểu keyboard wedge), chống quét trùng.
- **Tuần 3–4 – Offline-first:**
  - SQLite (`plus.sqlite`), 5 bảng local theo spec, **outbox pattern**: ghi event + cập nhật local state trong cùng 1 transaction.
  - Sync worker: theo `(jobId, sequence)`, gửi batch, xử lý kết quả từng event (SYNCED / CONFLICT / FAILED).
  - Kill app khi đang `SYNCING` → mở lại reset về `PENDING` (server idempotent nên gửi lại an toàn).
  - Lắng nghe `uni.onNetworkStatusChange` + retry có backoff; màn hình xem event FAILED/CONFLICT.
  - Tái sử dụng logic từ web: `packages/contracts` + các hàm thuần (state machine Job, backoff) – học cách share code web ↔ UniApp.
- ✅ Done khi: pass kịch bản FR-08 (start → offline → pause → resume → stop → kill app → online → 4 events sync, không trùng, UI báo thành công).

### Phase 4 – Andon + OEE UI (1 tuần)
- Andon list/detail, acknowledge/resolve, realtime trên web + notification trên mobile.
- Trang OEE: theo machine/line/shift, giải thích công thức ngay trên UI (tooltip), ghi rõ dữ liệu là mô phỏng.

### Phase 5 – Tích hợp backend thật (1.5 tuần) · *Gap 5*
- AI generate Spring Boot theo `packages/contracts` (Auth JWT, Machines, Jobs, Sync, WS, MQTT consumer). Bạn review từng PR.
- Chạy `docker compose up -d` (MySQL, Redis, TimescaleDB, Mosquitto), đổi `VITE_API_BASE` từ mock sang backend.
- **Bài tập debug Java:** tự tìm lỗi khi token hết hạn (filter nào trả 401), khi sync trả 409 (service nào chặn), đọc log/stack trace mà không nhờ AI trước.
- ✅ Done khi: web + mobile chạy với backend thật mà không sửa code UI (chỉ đổi config) → chứng minh contract tốt.

### Phase 6 – Đóng gói & chứng minh (1 tuần)
- Build APK, cài máy thật, chạy checklist SRS 10.4.
- Frontend performance report: dashboard 50 máy, 20 client WS, thời gian render, bundle size, Lighthouse.
- Web build + Nginx, GitHub Actions (lint, type-check, test, build), demo video online/offline/realtime.

---

## 5. Bài tập UX (mỗi phase 1 bài, lưu ở `docs/ux/`)

| Phase | Câu hỏi để tự đề xuất |
|---|---|
| 1 | Machine list 50+ máy: bảng hay lưới thẻ màu? Supervisor cần thấy gì trong 3 giây đầu? |
| 2 | Dashboard có cần đủ 8 widget + 5 chart không? Cái nào gộp hoặc bỏ được? |
| 3 | Operator đeo găng, PDA màn nhỏ: nút to, chọn lý do Pause bằng chip 1 chạm, trạng thái sync luôn thấy nhưng không gây nhiễu |
| 4 | Andon CRITICAL: phân biệt bằng gì ngoài màu (mù màu, ánh sáng xưởng)? |

Mỗi bài: 1 wireframe Figma + 3–5 dòng "vì sao đơn giản hơn spec".

---

## 6. Câu chuyện phỏng vấn sau dự án

- "Từ React sang Vue 3: những khác biệt reactivity tôi đã vấp và cách xử lý."
- "Dashboard 50 máy realtime chỉ re-render phần thay đổi, không leak memory – đây là số đo."
- "Offline sync với outbox, idempotency, per-stream ordering – kể cả kịch bản kill app giữa chừng."
- "Tôi làm frontend contract-first với mock server có chaos mode, nên khi gắn backend thật không phải sửa UI."
- "Tôi dùng AI generate backend nhưng review thế này… và đây là bug tôi bắt được."
