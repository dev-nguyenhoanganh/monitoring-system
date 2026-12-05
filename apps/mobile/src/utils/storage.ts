// Key-value storage đồng bộ của UniApp (localStorage trên H5, file trên App).
// Bọc try/catch vì storage có thể đầy hoặc dữ liệu cũ hỏng → coi như không có.

export function readJson<T>(key: string): T | null {
  try {
    const raw: unknown = uni.getStorageSync(key);
    if (raw === '' || raw === undefined || raw === null) return null;
    return (typeof raw === 'string' ? JSON.parse(raw) : raw) as T;
  } catch {
    return null;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    uni.setStorageSync(key, JSON.stringify(value));
  } catch {
    /* storage đầy: bỏ qua, lần sau đọc lại sẽ là null */
  }
}

export function removeKey(key: string): void {
  try {
    uni.removeStorageSync(key);
  } catch {
    /* ignore */
  }
}
