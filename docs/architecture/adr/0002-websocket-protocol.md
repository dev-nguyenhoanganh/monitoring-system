# ADR-0002: Raw WebSocket + JSON envelope (không dùng STOMP)

- Trạng thái: Đề xuất (chờ review)
- Ngày: 2026-12-04

## Bối cảnh

FR-05 yêu cầu realtime cho cả web và mobile, có JWT, subscription, heartbeat, reconnect và chống trùng.
Spring Boot hay đi kèm STOMP over WebSocket, nhưng UniApp dùng `uni.connectSocket`, không có STOMP client chạy ổn định sẵn.

## Quyết định

1. **Raw WebSocket**, một kết nối cho cả app, đường dẫn `/ws`.
2. **Xác thực lúc handshake** bằng query `?token=<accessToken>` vì browser và `uni.connectSocket` không gửi được header `Authorization` khi mở WebSocket.
   Server chỉ kiểm tra token một lần khi kết nối. Token sai hoặc hết hạn thì server đóng với mã `4401` hoặc `4402`.
3. **Envelope chung** cho mọi message, khai báo trong `packages/contracts/src/ws.ts`:
   ```ts
   interface WsEnvelope<TType, TPayload> { type: TType; id: string; ts: string; payload: TPayload }
   ```
   - `id`: duy nhất cho mỗi message, client dùng để **dedupe**.
   - Telemetry có `payload.sequence` tăng theo từng máy, client bỏ bản tin có sequence nhỏ hơn state hiện tại (**out-of-order**).
4. **Subscription theo kênh**: `factory:{id}`, `machine:{id}`, `jobs`. Client gửi `SUBSCRIBE` / `UNSUBSCRIBE`; server kiểm tra quyền và trả `SUBSCRIBED` hoặc `ERROR { code: 'FORBIDDEN_CHANNEL' }`.
5. **Heartbeat**: server gửi `HEARTBEAT` mỗi `heartbeatIntervalMs` (báo trong `WELCOME`). Không nhận được gì trong khoảng 2 chu kỳ thì client coi kết nối đã chết, kể cả khi `onclose` chưa được gọi (half-open). Client có thể chủ động gửi `PING` và nhận `PONG`.
6. **Sau khi reconnect**, client gọi REST lấy snapshot rồi mới áp dụng message mới. WS chỉ mang delta, không đảm bảo giao đủ.

## Hệ quả

- Token nằm trong URL có thể bị ghi vào access log của proxy. Ở môi trường thật cần WSS và tắt log query string, hoặc đổi sang "ticket" ngắn hạn lấy qua REST.
- Phải tự viết phần STOMP vốn có sẵn (subscribe, error frame), đổi lại web và mobile dùng chung được một client.
- Backend Spring ở Phase 5 dùng `TextWebSocketHandler` thay cho `@MessageMapping` của STOMP.

## Phương án đã cân nhắc

- **STOMP**: chuẩn và có sẵn trong Spring, nhưng không có client UniApp tốt.
- **Socket.IO**: tự reconnect và có room, nhưng có protocol riêng nên Spring không hỗ trợ native và client lớn.
- **SSE**: đơn giản và tự reconnect, nhưng chỉ một chiều (không gửi `SUBSCRIBE` được) và UniApp App không hỗ trợ `EventSource`.
