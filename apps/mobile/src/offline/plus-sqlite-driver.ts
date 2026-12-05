import type { SqlDriver } from './sqlite-store';

/**
 * Driver `plus.sqlite` (chỉ có trên App – runtime HTML5+ của UniApp).
 * API dạng callback → bọc thành Promise. Tài liệu: https://www.html5plus.org/doc/zh_cn/sqlite.html
 * Chưa chạy được trong CI (cần thiết bị/emulator); logic SQL được test qua `node:sqlite` cùng interface.
 */

interface PlusSqlite {
  isOpenDatabase(o: { name: string; path: string }): boolean;
  openDatabase(o: { name: string; path: string; success: () => void; fail: (e: { message?: string }) => void }): void;
  executeSql(o: { name: string; sql: string; success: () => void; fail: (e: { message?: string }) => void }): void;
  selectSql(o: { name: string; sql: string; success: (rows: unknown[]) => void; fail: (e: { message?: string }) => void }): void;
}

const plusSqlite = (): PlusSqlite => (globalThis as unknown as { plus: { sqlite: PlusSqlite } }).plus.sqlite;

export async function openPlusSqlite(name = 'factory_pulse'): Promise<SqlDriver> {
  const path = `_doc/${name}.db`;
  const db = plusSqlite();
  if (!db.isOpenDatabase({ name, path })) {
    await new Promise<void>((resolve, reject) =>
      db.openDatabase({ name, path, success: resolve, fail: (e) => reject(new Error(e.message ?? 'Không mở được SQLite')) }),
    );
  }
  return {
    exec: (statement) =>
      new Promise((resolve, reject) =>
        db.executeSql({ name, sql: statement, success: resolve, fail: (e) => reject(new Error(e.message ?? 'SQL lỗi')) }),
      ),
    select: <T>(statement: string) =>
      new Promise<T[]>((resolve, reject) =>
        db.selectSql({ name, sql: statement, success: (rows) => resolve(rows as T[]), fail: (e) => reject(new Error(e.message ?? 'SQL lỗi')) }),
      ),
  };
}
