import type { SqlDriver } from '@/offline/sqlite-store';

/**
 * Driver SQLite cho test, dùng `node:sqlite` (có sẵn trong Node 22) → chạy đúng câu SQL
 * mà App chạy qua plus.sqlite, kể cả ràng buộc PRIMARY KEY và ROLLBACK.
 * `path` cho phép "khởi động lại app": mở lại cùng file DB bằng một driver mới.
 */
export async function openNodeSqlite(path = ':memory:'): Promise<SqlDriver & { close(): void }> {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path);
  return {
    exec: async (sql) => {
      db.exec(sql);
    },
    select: async <T>(sql: string) => db.prepare(sql).all() as T[],
    close: () => db.close(),
  };
}
