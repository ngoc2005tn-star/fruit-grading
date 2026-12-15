# Bộ ảnh thật tham khảo cho mô-đun đo kích thước trái cây

**Ngày tổng hợp:** 13/12/2026
**Trạng thái:** Bộ ảnh hỗ trợ kiểm thử nhận diện/phân đoạn, chưa phải bộ dữ liệu đã hiệu chuẩn ArUco. Không ảnh nào được xác nhận đạt toàn bộ quy trình thực nghiệm yêu cầu.

## 1. Thành phần

| Loại | Số ảnh | Mức đáp ứng | Số nhóm nguồn |
|---|---:|---|---|
| Apple | 58 | Ảnh đơn quả, nền trắng đã xử lý, 12 góc gần hướng trục cuống/đáy; 46 góc quay khác | 27 lớp/phiên của nguồn, không phải 27 quả độc lập đã xác minh |
| Tomato | 105 | Ảnh đơn quả, nền trắng đã xử lý, 25 góc gần hướng trục cuống/đáy; 80 góc quay khác | 11 lớp/phiên nguồn, không phải 11 quả độc lập đã xác minh |
| Mango | 99 | Hai hướng ảnh trong phòng thí nghiệm, số đo vật lý đi kèm; 49 ID có 2 ảnh, 1 ID có 1 ảnh sau lọc | 50 sample ID |
| Banana | 65 | Quả riêng, nền sáng, các ngày chín khác nhau; một số ảnh chụp xiên hoặc cận | 13 nhóm ID liên thông qua ảnh sao chép, không phải số quả độc lập |
| **Tổng** | **327** | **Ảnh thật thu từ nguồn dữ liệu; không tạo thêm ảnh AI hoặc ghép marker** | |

Mỗi thư mục Fruit chứa các ảnh JPG gốc tải về (đổi tên để thuận tiện, không đổi pixel). Không đặt hậu tố _a/_b/_c vì không có chứng cứ rằng ảnh tuân theo ba điều kiện này.
Mức B trong manifest: ảnh chụp đơn quả gần hơn với tư thế/nền của bài toán, chưa hiệu chuẩn.
Mức C: ảnh tham khảo cho nhận dạng và phân đoạn (khung chụp sát, nhiều hướng quay).

## 2. Đánh giá điều kiện

- Vật chuẩn ArUco hoặc thước có kích thước biết trước: không thấy trên ảnh đã chọn, nên **không tạo tỷ lệ px/mm hay kích thước cm**.
- Khoảng cách marker-quả 2–5 cm: không áp dụng vì không có marker.
- Camera cách mặt bàn 40–50 cm, song song mặt bàn, 1x/2x, giữ nguyên độ cao: không xác minh được.
- Một quả trong khung: ưu tiên các ảnh này. Fruits-360 khung hình rất sát đường viền; chuối có một vài ảnh sát biên.
- Táo/cà chua cuống lên: chỉ đánh dấu góc gần trục cuống/đáy theo quan sát thumbnail, không xác định chắc bên cuống hoặc góc 90 độ. Một số cà chua còn lá đài.
- Xoài: ảnh hai hướng nhìn và số đo vật lý từ nguồn; không xác định mặt rộng nhất úp xuống bàn.
- Chuối: quả nằm nghiêng, không có số đo dây cung đầu-cuống. Các ảnh khác ngày có hình thái thay đổi do chín; không đồng nhất với bộ ba ảnh cùng thời điểm.
- Ánh sáng/nền: Fruits-360 nền trắng đã xử lý; xoài chủ yếu nền trắng/xám sáng, vài ảnh ám xanh/tím; chuối nền sáng. Chưa có bộ ba nền trắng/xám/xanh/gỗ trên cùng quả.
- Không gán nhãn Nhỏ/Vừa/Lớn dựa trên kích thước pixel. Không tự tạo số đo thước kẹp.
- Không dùng các ảnh không có số đo đối chứng để báo cáo MAE/RMSE đo kích thước, độ chính xác phân lớp kích thước, hoặc hiệu quả bù sai số phối cảnh.

## 3. Nguồn tải ảnh

**Fruits-360 original-size** — Mihai Oltean và cộng sự, phiên bản tại thời điểm tải: 2026.10.26.0, nguồn công khai: https://github.com/fruits-360/fruits-360-original-size ; giấy phép CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/
Chọn file JPG thật từ thư mục Training, nhiều lớp/phiên chụp; chọn các góc khác nhau, bỏ quả bị ăn/cắt hoặc hỏng rõ rệt và các khung lặp góc. Ảnh nguồn được tạo từ quá trình ghi hình quả quay và xử lý nền; không phải ảnh nguyên cảnh có vật chuẩn. File giấy phép nguồn giữ nguyên trong Documentation. URL từng ảnh ở manifest.csv.

**Alphonso Mangoes Image Dataset** — Akshatha Prabhu, N. Shobha Rani (2023), DOI https://doi.org/10.17632/8sjny373pz.1, https://data.mendeley.com/datasets/8sjny373pz/1 . Nguồn gốc có 71 mẫu với 142 ảnh, giấy phép CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ .
Bản phân phối AgML: https://huggingface.co/datasets/Project-AgML/Alphonso_Mango_phenotyping . Đọc 100 ảnh từ gói parquet công khai, giữ nguyên byte ảnh, loại 1 gần trùng trong cùng mẫu; 99 ảnh còn lại gồm 50 ID. Giữ nguyên các trường nguồn: fruit diameter (mm), width across schoulder (mm), Actual Weight (gms). Không đồng nhất fruit diameter với chiều dài đường thẳng cuống–chóp theo yêu cầu vì phương pháp đo cụ thể không được xác minh đối với mô-đun của bạn. Cột caliper_target_mm để trống.

**banana_ripening_dataset_day0_to_day7** — Samarth Sangolgi, Nidhi Narode, Minakshi Atre (2026), DOI https://doi.org/10.17632/d5tczj7fs7.1 ; https://data.mendeley.com/datasets/d5tczj7fs7/1 ; CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ .
Ảnh có ID/ngày nguồn. Source mô tả khoảng 30–35 mẫu, nhưng ZIP kiểm tra thực tế có 50 thư mục ID chứa 399 ảnh Day_*.jpg; chỉ có 217 mã SHA256 khác nhau (182 bản sao byte dư thừa). Nhiều file ảnh giống hệt nhau nằm ở các ID khác nhau. Gom nối ID nếu có ít nhất một ảnh SHA256 giống nhau, thu được 13 nhóm liên thông; không gọi đó là 13 quả, vì nhãn nguồn không đáng tin để xác định số quả. Sàng lọc thumbnail, bỏ các góc bị cắt rõ và nhiều ảnh quá giống nhau, ưu tiên ảnh thấy phần cong và hai đầu. Không giả lập kích thước/ID mới. Không dùng để tách train/test ngẫu nhiên; phải nhóm theo ID liên thông và kiểm tra thêm.

## 4. Nguồn có vật chuẩn/đo đạc đáng cân nhắc nhưng chưa đưa vào bộ ảnh

- DeViller và cộng sự (2025), Dryad: https://doi.org/10.5061/dryad.xgxd254tg . Hơn 12.000 ảnh táo (ảnh màu, đã hiệu chỉnh, nhị phân), hai góc nhìn; có bảng pixel/cm. Trang nguồn yêu cầu đăng nhập để tải, API trả Unauthorized. Không đưa các file lỗi tải vào bộ ảnh.
- IntegrALIMENTA Apple fruit laboratory images: https://hdl.handle.net/10261/397150 ; https://datos.gob.es/en/catalogo/ea0041268-integralimenta-apple-fruit-laboratory-images-dataset . Nghiên cứu ảnh đo khối lượng dùng đồng euro 1 làm tham chiếu; có đa dạng góc, khoảng cách, nền. Máy chủ trả 503 khi thử tải; không có file ảnh để kiểm chứng. Giấy phép công bố CC BY-NC-SA 4.0. Không đánh đồng khối lượng và đường kính.
- IntegrALIMENTA Banana fruit laboratory images: https://agris.fao.org/search/en/providers/124959/records/68b6c49668d9e680670074bd . 10.080 ảnh quả chuối, hai giống; bản ghi AGRIS báo truy cập embargo, chưa tải được. Nghiên cứu liên quan: https://www.sciencedirect.com/science/article/pii/S3050475925009364 .
- PFuji-Size: https://doi.org/10.34810/data141 ; https://pmc.ncbi.nlm.nih.gov/articles/PMC8633858/ . Dữ liệu ảnh táo trong phòng thí nghiệm có vật tham chiếu và đường kính thực tế, nhưng quy mô ảnh thô khoảng 27,2 GB, API kho không truy cập được; chưa lấy phần 25 quả trong phòng thí nghiệm. 
- Zhu và cộng sự (2022), cà chua: https://doi.org/10.3389/fpls.2022.859290 . Nghiên cứu sử dụng thẻ ô vuông 1×1 cm chụp hiệu chuẩn trước và nhiều quả cùng khung; không đúng yêu cầu một quả/ảnh và marker trong mọi ảnh, chưa tìm được tải bộ ảnh đơn quả phù hợp.
- AFruitDB: https://doi.org/10.17632/bz65dz2pbj.1 . Bộ ảnh chợ có các loại quả yêu cầu, không có xác nhận về vật chuẩn, thử API tải gặp lỗi 403/503.
- BananaID: https://doi.org/10.17632/h6n5srjjyw.1 . Dữ liệu phân lớp giống và độ chín; ưu tiên bộ gốc, API tải gặp 403. Không lấy ảnh augmented.
- RawRipe: https://github.com/ai-agriculture-circuits-and-systems/RawRipe . Thử xem mẫu ảnh nhưng nhiều ảnh trên cây, ảnh nhiều quả hoặc ảnh tách nền không rõ điều kiện chụp; không sử dụng.

## 5. Kiểm tra trùng ảnh

Mỗi file đã đọc thành công bằng Pillow. Kiểm tra SHA-256 byte gốc toàn bộ, SHA-256 ảnh RGB giải mã (cùng kích thước), dHash 64 bit và sai khác trung bình thumbnail 32×32 trong nhóm nguồn; đối với chuối so toàn loại. Ngưỡng gần trùng: dHash Hamming ≤5 và sai khác RGB trung bình <5, hoặc sai khác RGB trung bình <2,5. Dùng thumbnail để chọn nhiều góc và loại ảnh quá giống nhau. Giữ ảnh byte nguyên gốc; 3 ứng viên bị loại trong bước kiểm tra cuối, ngoài quá trình chọn mẫu và loại ảnh trùng ở nguồn chuối. Phép lọc không bảo đảm nhận ra tất cả ảnh gần trùng sau xoay/cắt hoặc hai ID là cùng một quả.

## 6. Tệp tài liệu

- Documentation/manifest.csv: nguồn và tên gốc, nhóm mẫu, góc ước lượng, nền, tình trạng marker/khoảng cách, cột số đo gốc (chỉ xoài), kích thước pixel, SHA-256, dHash, giấy phép, ghi chú.
- Documentation/excluded_duplicates.csv: ba ảnh ứng viên bị loại khi tạo bộ.
- Documentation/banana_duplicate_groups.csv: toàn bộ đường dẫn nguồn thuộc các nhóm SHA-256 trùng, để đối chiếu.
- Documentation/preview_*.jpg: ảnh ghép thumbnail xem nhanh, không tính là ảnh dữ liệu.
- Documentation/ground_truth_template.csv: mẫu trống để nhập số đo thực tế, không chứa giá trị giả.

## 7. Khuyến nghị dùng trong dự án

1. Chỉ sử dụng bộ này để thử phân đoạn, tìm đường viền, nhận diện và xử lý nền. Với ảnh không marker, mô-đun nên báo không thể quy đổi kích thước thật.
2. Dùng bộ xoài để kiểm tra khả năng liên kết ảnh với dữ liệu vật lý gốc, chưa gọi đường kính nguồn là độ dài yêu cầu.
3. Muốn đo sai số tuyệt đối, tự chụp mỗi loại 30–40 quả, mỗi quả 3 ảnh: nền trắng, nền khác, đổi vị trí/xoay. Dùng cùng camera và độ cao 40–50 cm, marker thật cách quả 2–5 cm, ghi kích thước marker và kiểm tra marker được nhận diện. Dùng thước kẹp đo đúng đại lượng. Lưu ID quả; không tách các ảnh của cùng quả sang nhiều tập đánh giá.
4. Riêng chuối: chiều dây cung nối hai đầu bao gồm cuống, không đo theo đường cong; cạnh dài hình chữ nhật bao quanh chỉ là đại lượng xấp xỉ, có thể khác dây cung với chuối cong mạnh hoặc tư thế thay đổi.
