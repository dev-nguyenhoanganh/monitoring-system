## Tóm tắt

<!-- Mô tả công việc bảo trì -->

## Issue liên quan

Closes #&lt;issue-id&gt;

## Thay đổi

- [ ] Cập nhật cấu hình dự án
- [ ] Xóa file hoặc code không dùng
- [ ] Cập nhật công cụ phát triển
- [ ] Bảo trì repository
- [ ] Khác:

## Kiểm tra

- [ ] Chức năng hiện có không bị ảnh hưởng
- [ ] Build thành công
- [ ] Các test hiện có vẫn pass

## Ảnh chụp màn hình

<!--
Bắt buộc với mọi PR (xem .claude/rules/pull-request.md).
Nên chụp: kết quả lệnh kiểm tra (`pnpm typecheck`, `pnpm test`, `pnpm build`).
Ảnh lưu ở audit/<issue-id>/ (thư mục bị gitignore, không commit) và gửi kèm trong thread Claude.
Liệt kê từng ảnh ở bảng dưới để reviewer biết đã kiểm tra những gì.
-->

| Ảnh (`audit/<issue-id>/`) | Nội dung | Cách tái hiện |
|---|---|---|
| `01-...png` | | |

## Checklist

- [ ] Đã chụp ảnh vào `audit/<issue-id>/`, gửi trong thread và liệt kê ở mục Ảnh chụp màn hình
- [ ] Không chứa thay đổi ngoài phạm vi issue
- [ ] Không chứa file bị cấm commit

## Hướng dẫn review

<!-- Dành cho reviewer. Tick từng bước sau khi kiểm tra. -->

- [ ] **Mục đích:** lý do bảo trì rõ ràng; thay đổi đúng với mô tả.
- [ ] **File bị xóa:** grep tên file, hàm hoặc config bị xóa; không còn chỗ nào tham chiếu đến chúng.
- [ ] **Cấu hình:** thay đổi cấu hình (`.gitignore`, settings, rules) không vô tình mở hoặc chặn thứ không mong muốn.
- [ ] **File cấm:** không có secrets, file local hay `.env` trong diff.
- [ ] **Không ảnh hưởng:** build và test hiện có vẫn chạy.
