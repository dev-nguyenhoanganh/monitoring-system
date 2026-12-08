## Tóm tắt

<!-- Mô tả thay đổi tài liệu -->

## Issue liên quan

Closes #&lt;issue-id&gt;

## Thay đổi tài liệu

- [ ] Cập nhật README
- [ ] Thêm hoặc cập nhật tài liệu kỹ thuật
- [ ] Cập nhật tài liệu API
- [ ] Cập nhật hướng dẫn cài đặt hoặc cấu hình

## Kiểm tra

- [ ] Nội dung tài liệu chính xác
- [ ] Đã kiểm tra các ví dụ code
- [ ] Các link và tham chiếu hợp lệ
- [ ] Không còn thông tin lỗi thời

## Ảnh chụp màn hình

<!--
Bắt buộc với mọi PR (xem .claude/rules/pull-request.md).
Nên chụp: trang tài liệu đã render (Rich diff trên GitHub hoặc wiki).
Ảnh lưu ở audit/<issue-id>/ (thư mục bị gitignore, không commit) và gửi kèm trong thread Claude.
Liệt kê từng ảnh ở bảng dưới để reviewer biết đã kiểm tra những gì.
-->

| Ảnh (`audit/<issue-id>/`) | Nội dung | Cách tái hiện |
|---|---|---|
| `01-...png` | | |

## Checklist

- [ ] Đã chụp ảnh vào `audit/<issue-id>/`, gửi trong thread và liệt kê ở mục Ảnh chụp màn hình
- [ ] Định dạng nhất quán
- [ ] Không chứa thay đổi ngoài phạm vi issue

## Hướng dẫn review

<!-- Dành cho reviewer. Tick từng bước sau khi kiểm tra. -->

- [ ] **Độ chính xác:** nhận định phụ thuộc nguồn có trích nguồn chính thức kèm ngày truy cập; nội dung chưa kiểm chứng được đánh dấu `UNVERIFIED` hoặc `TBD`.
- [ ] **Không bịa:** không có API, cấu hình, hành vi sản phẩm hay yêu cầu thi nào không có nguồn.
- [ ] **Ngôn ngữ:** nội dung viết bằng tiếng Việt, giữ thuật ngữ tiếng Anh quan trọng.
- [ ] **Đúng vị trí:** mỗi khái niệm nằm ở một nơi (kiến trúc ở `docs/architecture/`, hướng dẫn ở `docs/guide/`, lộ trình học ở `docs/learning/`); dùng link thay vì chép lại.
- [ ] **Hiển thị:** xem file ở tab "Files changed" dạng Rich diff; bảng, code block, heading hiển thị đúng.
- [ ] **Link:** mở thử các link và đường dẫn file trong tài liệu.
- [ ] **Ví dụ code:** ví dụ chạy được, hoặc được ghi rõ là minh họa.
- [ ] **File cấm:** không có `.env`, secrets hay file local không được phép commit.
