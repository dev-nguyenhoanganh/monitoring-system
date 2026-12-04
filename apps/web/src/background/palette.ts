/**
 * Bảng màu nền gradient động. Dùng chung cho shader (WebGL) và nền tĩnh CSS (fallback),
 * nên hai chế độ cho cùng một cảm giác màu.
 *
 * Chọn tông sáng (thép xanh, xanh ngọc, hổ phách nhạt) để:
 * - text trên panel glass và tiêu đề đặt thẳng trên nền vẫn đủ contrast (WCAG AA);
 * - khớp màu thương hiệu (primary #2463a6, accent #f5a524);
 * - không dùng tông tím (rule "Never" của taste-skill).
 */
export const BACKGROUND_PALETTE = {
  /** Nền chủ đạo, xám xanh rất nhạt. */
  base: '#e1e9f2',
  /** Dải xanh thép nhạt. */
  steel: '#b3cdea',
  /** Dải xanh ngọc nhạt. */
  teal: '#b2e0d8',
  /** Vệt hổ phách nhạt, gợi màu accent. */
  amber: '#f6d6a4',
} as const;

export type BackgroundPalette = typeof BACKGROUND_PALETTE;

/** Mã màu hex 6 ký tự → [r, g, b] trong khoảng 0..1 (dạng shader cần). */
export function hexToRgb01(hex: string): [number, number, number] {
  if (!/^#?[0-9a-f]{6}$/i.test(hex)) throw new Error(`Màu không hợp lệ: ${hex}`);
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
