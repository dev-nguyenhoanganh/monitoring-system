## Tóm tắt

<!-- Mô tả lỗi và ảnh hưởng của nó -->

## Issue liên quan

Closes #&lt;issue-id&gt;

## Nguyên nhân gốc (Root Cause)

<!-- Giải thích vì sao lỗi xảy ra -->

## Cách sửa

<!-- Giải thích lỗi đã được sửa như thế nào -->

## Các bước tái hiện lỗi

1.
2.
3.

## Kiểm tra

- [ ] Không còn tái hiện được lỗi
- [ ] Các chức năng liên quan hoạt động đúng
- [ ] Đã chạy regression test

## Ảnh chụp màn hình

<!--
Bắt buộc với mọi PR (xem .claude/rules/pull-request.md).
Nên chụp: trước khi sửa (lỗi tái hiện được) và sau khi sửa.
Ảnh lưu ở audit/<issue-id>/ (thư mục bị gitignore, không commit) và gửi kèm trong thread Claude.
Liệt kê từng ảnh ở bảng dưới để reviewer biết đã kiểm tra những gì.
-->

| Ảnh (`audit/<issue-id>/`) | Nội dung | Cách tái hiện |
|---|---|---|
| `01-...png` | | |

## Checklist

- [ ] Đã chụp ảnh vào `audit/<issue-id>/`, gửi trong thread và liệt kê ở mục Ảnh chụp màn hình
- [ ] Đã xử lý nguyên nhân gốc, không chỉ che triệu chứng
- [ ] Đã thêm hoặc cập nhật test
- [ ] Không chứa thay đổi ngoài phạm vi issue

## Hướng dẫn review

<!-- Dành cho reviewer. Tick từng bước sau khi kiểm tra. -->

- [ ] **Tái hiện lỗi:** trên `main`, làm theo các bước tái hiện và xác nhận lỗi có thật.
- [ ] **Nguyên nhân gốc:** đọc phần Root Cause; giải thích hợp lý và khớp với chỗ code được sửa.
- [ ] **Xác nhận đã sửa:** checkout branch, làm lại các bước tái hiện và xác nhận lỗi không còn.
- [ ] **Phạm vi sửa:** thay đổi nhỏ nhất có thể, không kèm refactor hay tính năng mới.
- [ ] **Test hồi quy:** có test thất bại trên `main` và pass trên branch này.
- [ ] **Ảnh hưởng lan rộng:** tìm các chỗ khác dùng cùng code hoặc cùng pattern lỗi, xem chúng có cần sửa theo không.
- [ ] **Regression:** các chức năng liên quan vẫn hoạt động; toàn bộ test hiện có vẫn pass.
