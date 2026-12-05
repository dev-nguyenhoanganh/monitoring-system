// Socket giả nối vào Hub của mock-server trong cùng process (bản demo web/mobile, test).
// Entry riêng để code app thường không import nhầm.
export { DemoSocket } from './demo-socket';
export type { HubConnection, HubLike, HubSocket } from './demo-socket';
