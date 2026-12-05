/**
 * Công tắc "giả lập mất mạng" cho bản demo H5 và cho test: transport trả status 0 như khi rớt Wi-Fi.
 * Không import mock-server → dùng được trong bundle thường mà không kéo mock vào.
 */
let simulatedOffline = false;
const listeners = new Set<(offline: boolean) => void>();

export function isSimulatedOffline(): boolean {
  return simulatedOffline;
}

export function setSimulatedOffline(value: boolean): void {
  simulatedOffline = value;
  listeners.forEach((fn) => fn(value));
}

export function onSimulatedOfflineChange(fn: (offline: boolean) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
