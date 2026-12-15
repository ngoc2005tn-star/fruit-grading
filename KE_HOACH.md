# Kế hoạch thực hiện đồ án (theo đề cương ngày 15/11/2026)

Đề tài: Xây dựng hệ thống phân loại trái cây ứng dụng một số kỹ thuật học sâu phục vụ bài toán phân cấp giá trị thương mại.
Thời gian: 10 tuần, 12/11/2026 – 21/01/2027. Ngày lập kế hoạch: 14/12/2026 (đang ở **tuần 5**).

---

## 1. Hiện trạng so với đề cương

| Hạng mục (PI) | Yêu cầu đề cương | Hiện trạng | Đánh giá |
|---|---|---|---|
| Dữ liệu AFruitDB (1.2) | Làm sạch, loại trùng, chia tập | 2.172 ảnh, 4 loại × 3 cấp, chia 70/15/15, có `removed.csv`, hình EDA | ✅ Xong |
| Dữ liệu bổ sung (1.2) | Fruits-360, FruitNet, Fresh&Rotten; quy đổi Good/Bad/Mixed, Fresh/Rotten → Grade 1/2/3 | Chưa dùng | ❌ Thiếu |
| Ảnh kích cỡ (1.2) | ≥ 500 ảnh có vật chuẩn **thẻ ngân hàng 85,6×53,98 mm** + số đo thước kẹp | `data/size/images` trống, `measurements.csv` mới 4 dòng mẫu; code dùng **ArUco 50 mm** | ❌ Trễ (lẽ ra xong tuần 3), lệch vật chuẩn |
| Nhận diện loại quả (2.2, 3.2) | MobileNetV3-L + ResNet-50 + EfficientNet-B0 | Mới có MobileNetV3-L: Acc 0,997 / F1 0,997 | ⚠️ Thiếu 2 baseline |
| Phân cấp chất lượng (2.2, 3.2) | Acc ≥ 85 %, F1 ≥ 0,80 | MobileNetV3-L 0,887/0,897; ResNet-50 0,923/0,933; EffNet-B0 0,899/0,907 | ✅ Đạt chỉ tiêu |
| Ước lượng kích cỡ (2.2, 3.1) | MAE ≤ 1,0 cm; Nhỏ/Vừa/Lớn đúng ≥ 85 % | Có `size_estimation.py`, `eval_size.py --fit`; ngưỡng là **giá trị tạm** | ⚠️ Có code, chưa có dữ liệu đánh giá |
| Kiểm thử ngoài tập (4.2) | Ảnh ngoài tập, nhiều nền/ánh sáng | 327 ảnh: Acc 0,881; **táo F1 chỉ 0,62** | ⚠️ Có kết quả, chưa commit, cần phân tích |
| Cấp giá trị thương mại (1.1) | Bảng quy tắc kích cỡ × cấp chất lượng | Chưa có | ❌ Thiếu |
| Ứng dụng web (4.1, 4.2) | Tải ảnh → loại, kích cỡ, cấp, giá trị, độ tin cậy; ≤ 2 s/ảnh CPU | `app/` trống | ❌ Chưa làm (tuần 8) |
| Báo cáo, slide (tuần 10) | 3 chương | Chưa | ⏳ |

Việc treo trong Git: `src/predict_folder.py`, `reports/external/` chưa commit; `data/external/` nên đưa vào `.gitignore` (ảnh), chỉ giữ `README_VI.md`.

---

## 2. Các điểm cần chốt với GVHD (tuần này)

1. **Vật chuẩn**: đề cương ghi thẻ ngân hàng, code dùng ArUco 50 mm.
   Đề xuất: giữ ArUco làm phương án chính (phát hiện ổn định, tự kiểm tra chụp nghiêng) và bổ sung chế độ thẻ ngân hàng (phát hiện hình chữ nhật tỉ lệ 1,586) để bám đề cương. Hoặc xin sửa đề cương sang ArUco.
2. **Số ảnh kích cỡ**: 500 ảnh với 4 loại quả ⇒ ~125 ảnh/loại (không phải 100). Ví dụ: 4 loại × ~42 quả × 3 ảnh (`_a/_b/_c`: các nền/ánh sáng khác nhau).
3. **Dữ liệu bổ sung**: dùng ở mức nào (xem mục 3, tuần 5).

---

## 3. Kế hoạch các tuần còn lại

### Tuần 5 (10/12 – 16/12) — Hoàn thiện nhận diện loại quả + dữ liệu bổ sung
- [ ] Commit `predict_folder.py`, `reports/external/`; bổ sung `.gitignore` cho `data/external/*/`.
- [ ] Huấn luyện `--task fruit` với **resnet50** và **efficientnet_b0** trên Kaggle (cùng cấu hình 224×224, cùng augmentation) → cập nhật `model_comparison.csv`.
- [ ] Chạy `predict_folder.py` cho cả 3 mô hình fruit trên 327 ảnh ngoài → so sánh độ bền ngoài miền.
- [ ] Phân tích lỗi táo (recall 0,55): xem `errors.png`, nhầm sang lớp nào, do nền trắng/khung sát hay màu.
- [ ] Viết **bảng hướng dẫn nhãn** quy đổi: FruitNet Good→G1, Mixed→G2, Bad→G3; Fresh→G1/G2 (theo quan sát), Rotten→G3. Chỉ lấy 4 loại quả của đề tài.
- [ ] Lưu ý rò rỉ: một phần ảnh ngoài (táo, cà chua) lấy từ **Fruits-360** → nếu đưa Fruits-360 vào huấn luyện phải tách theo lớp/phiên nguồn, hoặc giữ Fruits-360 chỉ làm tập kiểm thử ngoài.
- Kết quả: bảng 3 mô hình fruit; bảng hướng dẫn nhãn.

### Tuần 6 (17/12 – 23/12) — Phân cấp chất lượng + thu thập ảnh kích cỡ (bù tuần 3)
- [ ] Đánh giá mô hình grade theo từng loại quả (F1 cấp × loại), phân tích cặp nhầm G1↔G2, G2↔G3.
- [ ] Kiểm thử mô hình grade trên FruitNet/Fresh&Rotten đã quy đổi (tập kiểm thử ngoài miền); nếu kém nhiều, thử thêm vào huấn luyện và so sánh.
- [ ] Chốt mô hình triển khai: MobileNetV3-L (chính, nhanh) — ghi rõ ResNet-50 chính xác hơn ~3,7 điểm nhưng chậm ~3 lần.
- [ ] **Bắt đầu chụp ảnh kích cỡ** (song song): in marker/chuẩn bị thẻ, đo thước kẹp, ghi `measurements.csv`. Mục tiêu tuần này ≥ 50 %.
- Kết quả: mô hình phân cấp chất lượng; bảng so sánh + nhận xét lỗi.

### Tuần 7 (24/12 – 30/12) — Ước lượng kích cỡ
- [ ] Chụp xong ≥ 500 ảnh, kiểm tra từng ảnh có phát hiện được vật chuẩn.
- [ ] (Nếu chốt) cài đặt chế độ thẻ ngân hàng trong `size_estimation.py`.
- [ ] Chia ảnh kích cỡ theo **quả** (không theo ảnh) thành tập hiệu chỉnh/kiểm thử, chạy `eval_size.py --fit` trên tập hiệu chỉnh, đánh giá MAE trên tập kiểm thử.
- [ ] Xác định ngưỡng Nhỏ/Vừa/Lớn từ phân bố đo thực (hoặc tiêu chuẩn thương mại có trích dẫn), cập nhật `thresholds_mm`.
- [ ] Viết **bảng quy tắc cấp giá trị thương mại** (vd. Loại I = G1 + Vừa/Lớn; Loại II = G1 Nhỏ hoặc G2; Loại III = G3) vào `config.yaml`.
- Kết quả: chức năng kích cỡ; bảng sai số MAE theo loại quả, theo nền.

### Tuần 8 (31/12 – 06/01) — Ứng dụng web
- [ ] Kiến trúc: FastAPI (API suy luận) + giao diện HTML/JS đơn giản (hoặc Streamlit nếu cần nhanh).
- [ ] Pipeline: ảnh → nhận diện loại quả → phân cấp chất lượng → ước lượng kích cỡ (nếu có vật chuẩn) → tra bảng giá trị thương mại.
- [ ] Hiển thị: loại quả, cấp, kích cỡ (mm/cm + Nhỏ/Vừa/Lớn), cấp giá trị, độ tin cậy, ảnh minh họa đo, cảnh báo (không thấy vật chuẩn, chụp nghiêng, độ tin cậy thấp).
- [ ] Sao chép trọng số dùng cho app vào `models/`.
- Kết quả: giao diện web; hướng dẫn sử dụng.

### Tuần 9 (07/01 – 13/01) — Kiểm thử và tối ưu
- [ ] Kiểm thử với ảnh tự chụp mới (nhiều nền, ánh sáng), ghi lại ca lỗi.
- [ ] Đo thời gian end-to-end trên CPU (mục tiêu ≤ 2 s/ảnh); nếu cần: tắt TTA, export ONNX, giảm `work_px`.
- [ ] Sửa lỗi, hoàn thiện giao diện; viết báo cáo kiểm thử.
- Kết quả: bản demo ổn định; báo cáo kiểm thử.

### Tuần 10 (14/01 – 21/01) — Hoàn thiện
- [ ] Báo cáo 3 chương: (1) Tổng quan và cơ sở lý thuyết; (2) Phương pháp, mô hình, thiết kế hệ thống; (3) Thực nghiệm, đánh giá, kết luận.
- [ ] README: cài đặt, chạy, tải trọng số; đóng gói mã nguồn.
- [ ] Slide và kịch bản demo.

> Nên viết báo cáo dần từ tuần 5: mỗi tuần chuyển kết quả (bảng, hình) vào chương 2–3 để tuần 10 chỉ còn hoàn thiện.

---

## 4. Bảng chỉ tiêu cần đạt (theo dõi)

| Chỉ tiêu | Ngưỡng | Hiện tại |
|---|---|---|
| Loại quả – Accuracy / F1 macro | ≥ 0,90 / ≥ 0,88 | 0,997 / 0,997 (MobileNetV3-L) |
| Chất lượng – Accuracy / F1 macro | ≥ 0,85 / ≥ 0,80 | 0,887 / 0,897 (MobileNetV3-L) |
| Kích cỡ – MAE | ≤ 1,0 cm | chưa đo |
| Kích cỡ – Nhỏ/Vừa/Lớn đúng | ≥ 85 % | chưa đo |
| Thời gian xử lý web (CPU) | ≤ 2 s/ảnh | ~0,15 s chỉ nhận diện (có TTA); chưa đo end-to-end |

## 5. Rủi ro

| Rủi ro | Ứng phó |
|---|---|
| Ảnh kích cỡ trễ (đã trễ 3 tuần) | Ưu tiên chụp ngay tuần 6; nhiều ảnh/quả để đủ 500 ảnh nhanh |
| MAE > 1 cm với chuối/xoài (quả cong, đo chiều dài) | Dùng hiệu chỉnh tuyến tính `--fit`; đo dây cung thống nhất; ghi rõ giới hạn |
| Mô hình kém trên ảnh thực tế (như táo) | Thêm dữ liệu bổ sung có kiểm soát rò rỉ; augmentation nền/ánh sáng |
| Thời gian Kaggle GPU hạn chế | Huấn luyện baseline fruit trước, dồn vào một phiên |
