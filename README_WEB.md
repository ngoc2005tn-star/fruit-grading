# FruitGrade AI – Giao diện web

Hệ thống phân loại trái cây thông minh: nhận diện loại quả, đánh giá ngoại quan, đo kích thước bằng thẻ ngân hàng làm vật chuẩn (85,6 × 53,98 mm; ArUco là tùy chọn) và đề xuất cấp thương mại A/B/C.

- **Backend:** FastAPI (`app/main.py`, `app/api_v1.py`) – dùng chung mô hình và mã đo kích thước của đồ án.
- **Frontend:** HTML + CSS + JavaScript thuần (ES modules) trong `app/static/` – **không cần Node.js, không cần build**. Kiểu dữ liệu TypeScript của API nằm ở `app/static/js/services/types.d.ts`.

## 1. Cài đặt

```powershell
# trong thư mục gốc dự án, đã kích hoạt .venv
python -m pip install fastapi uvicorn python-multipart
python -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu   # nếu chưa cài
```

Cần có sẵn trên máy:

| Tệp / thư mục | Dùng cho | Bắt buộc |
|---|---|---|
| `models/fruit_model.pt`, `models/grade_model.pt` | 2 mô hình học sâu | Có |
| `outputs/` (kết quả huấn luyện từ Kaggle) | Trang **Đánh giá mô hình AI** | Không – thiếu thì trang báo "chưa có dữ liệu" |
| `data/processed/images/labels.csv` | Bảng chia tập train/val/test | Không |
| `reports/external*/report.txt` (`src/predict_folder.py`) | Kết quả kiểm thử ảnh ngoài | Không |

## 2. Chạy

```powershell
uvicorn app.main:app --reload
```

Mở **http://127.0.0.1:8000**. Tài liệu API tương tác: **http://127.0.0.1:8000/api/docs**.

## 3. Các trang

| Đường dẫn | Trang | Ghi chú |
|---|---|---|
| `/` | Giới thiệu | Trang công khai |
| `/dashboard` | Tổng quan | KPI + biểu đồ từ lịch sử đã lưu, lọc theo thời gian |
| `/analysis` | Phân tích trái cây | Tải ảnh / camera, chọn vật chuẩn, lớp phủ AI, zoom, toàn màn hình, lưu, xuất CSV/JSON |
| `/grading` | Phân cấp thương mại | Tiêu chí A/B/C theo từng loại quả, chỉnh ngưỡng |
| `/history` | Lịch sử | Tìm kiếm, lọc, sắp xếp, phân trang, xem chi tiết, xóa có xác nhận, xuất CSV |
| `/reports` | Thống kê & báo cáo | Lọc ngày/tuần/tháng/khoảng ngày/loại quả, xuất CSV (UTF-8 BOM, mở được bằng Excel) |
| `/models` | Đánh giá mô hình AI | Chỉ số thực nghiệm đọc từ `outputs/` |
| `/settings` | Cài đặt | Sáng/tối, đơn vị mm/cm, vật chuẩn, địa chỉ API, tiêu chí phân cấp |

## 4. Phần nào là thật, phần nào là demo

**Chạy với backend (bình thường):** mọi kết quả phân tích là thật – loại quả và chất lượng do 2 mô hình MobileNetV3 dự đoán; vùng quả, màu và hình dạng do xử lý ảnh; kích thước chỉ có khi tìm thấy vật chuẩn (thẻ hoặc marker ArUco). Lịch sử lưu trong `data/history/`.

**Chế độ demo** (tự bật khi không kết nối được backend, hoặc bật trong Cài đặt):
- Có 4 **ảnh mẫu** (ảnh thật từ bộ dữ liệu công khai) với kết quả **gán sẵn để minh họa**, luôn gắn nhãn **DEMO**.
- Ảnh người dùng tự tải lên **chỉ được xem trước**, không bị gán kết quả AI giả.
- Lịch sử demo lưu trong `localStorage` của trình duyệt.
- Trang Đánh giá mô hình không hiển thị số liệu.

**Chưa có / giới hạn hiện tại:**
- `defect_percent` (tỷ lệ diện tích khuyết điểm): luôn `null` – mô hình chưa phân đoạn khuyết điểm.
- Mỗi ảnh xử lý **một quả**; giao diện đã hỗ trợ nhiều đối tượng khi backend trả về.
- IoU/mAP không áp dụng (mô hình phân loại, vùng quả tách bằng GrabCut).
- Tiêu chí A/B/C là **đề xuất minh họa** của đồ án, chưa phải quy chuẩn thương mại.

## 5. API v1

```
GET    /api/v1/health                 trạng thái dịch vụ
GET    /api/v1/config                 cấu hình phân cấp mặc định, thông tin đồ án
GET    /api/v1/models                 mô hình + số liệu thực nghiệm
GET    /api/v1/models/{run}/confusion ảnh confusion matrix
POST   /api/v1/analyze                multipart: image, model_id?, reference_type? (card | aruco | none; mặc định card), marker_size_mm? (chỉ cho aruco), grading_profile? (JSON)
GET    /api/v1/history                lịch sử
POST   /api/v1/history                {"analysis_id": "..."}  lưu kết quả vừa phân tích
GET    /api/v1/history/{id}/image     ảnh đã lưu
DELETE /api/v1/history/{id}           xóa
```

Ví dụ `grading_profile`: `{"min_confidence": 0.6, "thresholds_mm": {"apple": [65, 75]}}`.

## 6. Cấu trúc frontend

```
app/static/
├── index.html
├── css/app.css                 design system (sáng/tối)
├── img/                        ảnh minh họa có giấy phép (xem bên dưới)
└── js/
    ├── app.js                  router, sidebar, header, giao diện sáng/tối
    ├── icons.js, util.js
    ├── services/               api.js (ApiService + DemoService), types.d.ts, demo-data.js
    ├── components/             ui, charts, viewer (ảnh + lớp phủ), stats, record, criteria
    └── pages/                  home, dashboard, analysis, grading, history, reports, models, settings
```

## 7. Nguồn ảnh minh họa

- Táo, cà chua: Fruits-360 – CC BY-SA 4.0
- Xoài: Alphonso Mangoes dataset, Mendeley Data – CC BY 4.0
- Chuối (trang chủ và minh họa A/B/C): Banana ripening dataset, Mendeley Data – CC BY 4.0

Ảnh minh họa không phải dữ liệu huấn luyện mô hình.
