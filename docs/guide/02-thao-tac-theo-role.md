# 02 – Thao tác theo role

## Ai được làm gì

| Màn hình | ADMIN | SUPERVISOR | OPERATOR |
|---|---|---|---|
| Dashboard `/dashboard` | Xem | Xem | Không (403) |
| Máy móc `/machines` | 50 máy | 50 máy | 10 máy được giao |
| Chi tiết máy `/machines/:id` | Xem | Xem | Chỉ máy được giao |
| Andon `/andon` | Xác nhận, xử lý | Xác nhận, xử lý | Không (403) |
| Jobs `/jobs` | Chỉ xem | Chỉ xem | Start / Pause / Resume / Stop |

Menu bên trái chỉ hiện mục mà role được vào. Gõ thẳng URL của trang không được phép sẽ ra trang 403:

![Trang 403](images/12-forbidden.png)

## Thanh trên cùng

- **Chỉ báo Realtime**: chấm xanh "trực tuyến" là WebSocket đang chạy. Khi mất kết nối, chỉ báo chuyển vàng hoặc đỏ và đếm ngược "thử lại sau Xs"; bấm vào để thử lại ngay. App tự kết nối lại và tải lại dữ liệu, không cần F5.

  ![Chỉ báo đang kết nối lại](images/03-connection-indicator.png)

- **Nút tạm dừng nền động** (biểu tượng ⏸/▶ cạnh chỉ báo Realtime; trang đăng nhập có ở góc trên phải): bật/tắt animation của nền gradient. Lựa chọn được nhớ trên trình duyệt. Mặc định nền chạy trên máy tính và đứng yên trên điện thoại. Nếu hệ điều hành bật "giảm chuyển động" (reduced motion), nền luôn đứng yên và nút bị khóa.

- **Menu tài khoản** (tên + role): đăng xuất.
- Nút ☰ thu gọn sidebar. Màn hình hẹp (≤ 900px) tự thu gọn.

Phiên đăng nhập tự gia hạn (refresh token). Chỉ khi refresh token hết hạn hoặc bị thu hồi, app mới đưa về trang đăng nhập và quay lại đúng trang cũ sau khi đăng nhập.

## Dashboard (ADMIN, SUPERVISOR)

![Dashboard](images/02-dashboard.png)

| Khu vực | Ý nghĩa |
|---|---|
| 7 thẻ KPI | Tổng số máy, đang chạy, chờ, dừng, Andon đang mở, sản lượng, OEE. Di chuột vào biểu tượng ⓘ của OEE để xem công thức |
| Trạng thái máy | Mỗi ô là một máy, màu theo trạng thái, kèm nhiệt độ. Di chuột để xem chi tiết, bấm để mở trang máy |
| Phân bố trạng thái | Donut số máy theo trạng thái |
| OEE trend, Production trend, Downtime Pareto | Biểu đồ theo khoảng thời gian đã chọn. Nhãn **Simulated** nghĩa là số liệu do mock mô phỏng |
| Production Waterfall | Sản lượng kế hoạch trừ lần lượt ba loại tổn thất OEE, còn lại sản phẩm đạt (xem bên dưới) |
| Machine Status Timeline | Mỗi máy một hàng, mỗi đoạn trạng thái là một thanh màu (xem bên dưới) |

Bộ lọc phía trên: **line** (Line 1/2/3) và khoảng **4 giờ / 8 giờ / 24 giờ**. Bộ lọc được lưu trên URL (`?line=&range=`), nên có thể gửi link cho người khác. **Làm mới** tải lại toàn bộ số liệu REST.

### Production Waterfall

![Downtime Pareto và Production Waterfall](images/13-dashboard-pareto-waterfall.png)

Đọc từ trái sang phải:

| Cột | Ý nghĩa |
|---|---|
| Kế hoạch | Sản lượng lý thuyết = thời gian kế hoạch (không tính thời gian bảo trì) × tốc độ lý tưởng |
| Dừng máy | Tổn thất **Availability**: sản phẩm mất do máy dừng hoặc chờ |
| Chạy chậm | Tổn thất **Performance**: máy chạy nhưng chậm hơn tốc độ lý tưởng |
| Sản phẩm lỗi | Tổn thất **Quality**: sản phẩm làm ra nhưng không đạt |
| Đạt | Sản phẩm đạt = Kế hoạch − ba loại tổn thất, xấp xỉ Kế hoạch × OEE |

Cột tổng màu xanh đứng từ 0, cột tổn thất màu cam "treo" từ mức còn lại trước đó. Di chuột vào cột để xem số sản phẩm và tỉ lệ % so với kế hoạch. Cột tổn thất cao nhất là chỗ nên cải thiện trước.

### Machine Status Timeline

![Machine Status Timeline](images/14-dashboard-timeline.png)

Mỗi hàng là một máy (mã máy ở trục trái), trục ngang là thời gian. Màu giống lưới máy: xanh lá đang chạy, xanh dương chờ, cam dừng, tím bảo trì, xám mất tín hiệu. Di chuột vào một thanh để xem máy, trạng thái, giờ bắt đầu, giờ kết thúc và thời lượng. Đoạn đang diễn ra được kéo dài tới thời điểm tải dữ liệu.

Mock chỉ lưu lịch sử từ lúc server khởi động, nên ngay sau `pnpm dev` timeline chỉ dài vài phút và nhãn giờ trên trục ngang có thể lặp lại. Để server chạy lâu hơn thì timeline đầy đủ hơn.

Ô máy và các thẻ máy/sản lượng cập nhật realtime. Thẻ Andon và OEE làm mới mỗi 30 giây và ngay sau khi có sự kiện Andon.

## Máy móc

![Danh sách máy](images/04-machine-list.png)

- Tìm theo mã hoặc tên máy, lọc theo line và trạng thái. Bộ lọc nằm trên URL.
- Hai nút góc phải đổi giữa dạng **bảng** và **lưới thẻ**; lựa chọn được nhớ cho lần sau.
- Danh sách lấy từ REST; bấm **Làm mới** để cập nhật. Trang chi tiết mới là nơi số liệu chạy realtime.
- Bấm mã máy để mở chi tiết.

### Chi tiết máy

![Chi tiết máy](images/05-machine-detail.png)

KPI của máy, Job hiện tại, timeline trạng thái và bảng telemetry mới nhất đều cập nhật realtime (dòng telemetry mới nằm trên cùng, giữ tối đa 200 dòng). Mã máy không tồn tại hoặc không được giao sẽ báo lỗi rõ ràng.

## Andon (ADMIN, SUPERVISOR)

Cảnh báo Andon do máy sinh ra (máy dừng, mất tín hiệu, nhiệt độ cao). Vòng đời: **Mới (OPEN) → Đã xác nhận (ACKNOWLEDGED) → Đã xử lý (RESOLVED)**, chỉ đi một chiều.

![Danh sách Andon và notification](images/06-andon-list.png)

- **Badge đỏ** cạnh menu Andon là số cảnh báo đang mở; cập nhật realtime ở mọi trang.
- **Cảnh báo mới** hiện notification ở góc phải dưới (tối đa 3 cái cùng lúc; trên điện thoại chỉ 1 cái mới nhất để không che màn hình). Mức Nghiêm trọng giữ đến khi bạn đóng; mức khác tự tắt sau 6 giây. Bấm notification để mở trang Andon.
- Mức độ hiển thị bằng biểu tượng + chữ + màu (không chỉ dựa vào màu): Nghiêm trọng (×), Cảnh báo (!), Thông tin (i).
- Lọc theo trạng thái (Tất cả / Mới / Đã xác nhận / Đã xử lý) và mức độ. Cảnh báo mới xuất hiện đầu danh sách khi đang ở trang 1.

Thao tác:

| Nút | Khi nào bật | Kết quả |
|---|---|---|
| **Xác nhận** | Cảnh báo đang Mới | Ghi nhận bạn đã thấy và đang xử lý |
| **Xử lý** | Chưa Đã xử lý | Mở hộp thoại nhập ghi chú (không bắt buộc), rồi đóng cảnh báo |

![Hộp thoại xử lý](images/07-andon-resolve.png)

Bấm một dòng để mở ngăn chi tiết (ai xác nhận, ai xử lý, lúc nào, ghi chú). Nếu người khác đã xử lý trước bạn, app báo lỗi `409` và tải lại trạng thái đúng của cảnh báo.

## Jobs

State machine của Job (FR-06):

```text
PENDING --Start--> RUNNING --Pause--> PAUSED --Resume--> RUNNING --Stop--> COMPLETED
                                      PAUSED --Stop--> COMPLETED
```

### Operator

![Jobs của operator](images/09-jobs-operator.png)

- Chỉ thấy Job trên 10 máy được giao. Bật **Của tôi** để chỉ xem Job của mình hoặc chưa có ai nhận.
- Bấm một Job để mở ngăn chi tiết. Nút nào không hợp lệ với trạng thái hiện tại sẽ bị khoá.
- **Pause** bắt buộc chọn lý do dừng:

  ![Chọn lý do pause](images/10-jobs-pause-reason.png)

- **Stop** hỏi xác nhận trước khi kết thúc Job.
- Khi một thao tác đang gửi, mọi nút của Job đó bị khoá để tránh bấm hai lần.
- Nếu server từ chối (ví dụ máy đang chạy Job khác), app hiện thông báo lỗi của server và tải lại Job:

  ![Lỗi 409](images/11-jobs-409.png)

`/jobs?id=JOB-001` mở thẳng chi tiết một Job (dùng để chia sẻ link).

### Supervisor, Admin

![Jobs của supervisor](images/08-jobs-supervisor.png)

Chỉ xem, lọc theo trạng thái và máy. Khi operator thao tác, trạng thái Job trên màn hình supervisor đổi ngay (realtime), không cần làm mới.
