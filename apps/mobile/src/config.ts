import { API_BASE_PATH } from '@factory-pulse/contracts';

/** Bản demo (`--mode demo`): mock-server chạy ngay trong app, không cần server. Hằng lúc build. */
export const IS_DEMO = import.meta.env.MODE === 'demo';

/**
 * Base URL của API.
 * - H5 dev: `/api/v1` đi qua proxy của vite tới mock-server (:4000).
 * - App trên điện thoại: không có proxy, phải là địa chỉ máy chạy mock trong LAN,
 *   đặt bằng `VITE_API_ORIGIN=http://192.168.x.x:4000` khi build.
 */
export const API_BASE_URL = `${import.meta.env.VITE_API_ORIGIN ?? ''}${API_BASE_PATH}`;
