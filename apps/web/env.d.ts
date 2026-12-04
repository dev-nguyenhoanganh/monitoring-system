/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string;
  readonly VITE_MOCK_TARGET?: string;
  /** URL WebSocket đầy đủ (ws:// hoặc wss://…/ws). Mặc định cùng host với trang, đi qua proxy `/ws`. */
  readonly VITE_WS_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
