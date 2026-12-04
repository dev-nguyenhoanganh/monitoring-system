export interface PageSlice<T> {
  items: T[];
  total: number;
}

export interface UpsertOptions {
  /** Bản ghi mới có khớp bộ lọc đang xem không. */
  matches: boolean;
  /** Bản ghi chưa có trong trang: chèn lên đầu (chỉ đúng khi list sắp xếp mới nhất trước và đang ở trang 1). */
  prependIfNew: boolean;
  /** Kích thước trang, để cắt bớt khi chèn. */
  size: number;
}

/**
 * Cập nhật một trang dữ liệu với bản ghi mới nhận (từ response của action hoặc từ WebSocket) mà không cần gọi lại API.
 * - Có trong trang + vẫn khớp filter → thay tại chỗ.
 * - Có trong trang + hết khớp filter (ví dụ đang lọc OPEN mà alert vừa được acknowledge) → bỏ khỏi trang.
 * - Chưa có + khớp + được phép chèn → chèn đầu trang.
 * Trả về chính `page` nếu không đổi gì để caller biết khỏi gán lại.
 */
export function upsertIntoPage<T extends { id: string }>(page: PageSlice<T>, item: T, opts: UpsertOptions): PageSlice<T> {
  const idx = page.items.findIndex((x) => x.id === item.id);
  if (idx >= 0) {
    if (opts.matches) {
      const items = page.items.slice();
      items[idx] = item;
      return { items, total: page.total };
    }
    return { items: page.items.filter((_, i) => i !== idx), total: Math.max(0, page.total - 1) };
  }
  if (opts.matches && opts.prependIfNew) {
    return { items: [item, ...page.items].slice(0, opts.size), total: page.total + 1 };
  }
  return page;
}
