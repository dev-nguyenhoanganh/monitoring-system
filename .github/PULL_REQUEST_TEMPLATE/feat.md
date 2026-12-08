## Tóm tắt

<!-- Mô tả tính năng mới và mục đích của nó -->

## Issue liên quan

Closes #&lt;issue-id&gt;

## Thay đổi

- [ ] Thêm chức năng mới
- [ ] Triển khai business logic cần thiết
- [ ] Cập nhật UI/component (nếu có)
- [ ] Xử lý trạng thái loading, error và empty (nếu có)

## Kiểm thử

- [ ] Unit test
- [ ] Integration test
- [ ] Kiểm thử thủ công

## Acceptance Criteria

- [ ] Đáp ứng toàn bộ acceptance criteria của issue
- [ ] Không làm hỏng chức năng hiện có

## Ảnh chụp màn hình

<!--
Bắt buộc với mọi PR (xem .claude/rules/pull-request.md).
Nên chụp: luồng chính của tính năng trên UI và các trạng thái loading, error, empty.
Ảnh lưu ở audit/<issue-id>/ (thư mục bị gitignore, không commit) và gửi kèm trong thread Claude.
Liệt kê từng ảnh ở bảng dưới để reviewer biết đã kiểm tra những gì.
-->

| Ảnh (`audit/<issue-id>/`) | Nội dung | Cách tái hiện |
|---|---|---|
| `01-...png` | | |

## Checklist

- [ ] Đã chụp ảnh vào `audit/<issue-id>/`, gửi trong thread và liệt kê ở mục Ảnh chụp màn hình
- [ ] Code tuân theo quy ước của dự án
- [ ] Không chứa secrets hoặc file bị cấm commit
- [ ] Không chứa thay đổi ngoài phạm vi issue

## Hướng dẫn review

<!-- Dành cho reviewer. Tick từng bước sau khi kiểm tra. -->

- [ ] **Đối chiếu yêu cầu:** đọc issue, liệt kê acceptance criteria và kiểm tra từng tiêu chí đã được đáp ứng trong diff.
- [ ] **Phạm vi:** diff chỉ chứa thay đổi của tính năng này, không có refactor hay sửa lỗi ngoài phạm vi.
- [ ] **Chạy thử:** checkout branch, chạy ứng dụng (`pnpm dev`) và thử luồng chính theo mô tả PR.
- [ ] **Edge case:** thử input rỗng, input sai, lỗi mạng/API và các trạng thái loading, error, empty.
- [ ] **Test:** test mới kiểm tra đúng hành vi của tính năng, không chỉ chạy qua code; toàn bộ test hiện có vẫn pass.
- [ ] **Thiết kế:** không có abstraction hay dependency thừa; tên biến, hàm và file rõ nghĩa.
- [ ] **Bảo mật:** không lộ API key, credentials; input từ bên ngoài được validate.
- [ ] **Tài liệu:** README hoặc ghi chú được cập nhật nếu cách dùng thay đổi.
