"""Tạo marker ArUco để in làm vật chuẩn đo kích cỡ.

Chạy:  python src/make_aruco.py
Kết quả: reports/aruco_marker_A4.png  - trang A4 (300 dpi) có 1 marker cạnh 5 cm.

Khi in: chọn khổ A4, tỉ lệ 100% / "Actual size" (KHÔNG chọn "Fit to page"),
sau đó dùng thước đo lại cạnh ô đen ngoài cùng; nếu khác 5,0 cm thì sửa MARKER_CM trong config.yaml cho đúng.
"""
from pathlib import Path

import cv2
import numpy as np

DPI = 300
MARKER_CM = 5.0
A4_CM = (21.0, 29.7)
cm2px = lambda cm: int(round(cm / 2.54 * DPI))

dictionary = cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_4X4_50)
marker = cv2.aruco.generateImageMarker(dictionary, 0, cm2px(MARKER_CM))

page = np.full((cm2px(A4_CM[1]), cm2px(A4_CM[0])), 255, np.uint8)
y0, x0 = cm2px(3), (page.shape[1] - marker.shape[1]) // 2
page[y0:y0 + marker.shape[0], x0:x0 + marker.shape[1]] = marker

txt_y = y0 + marker.shape[0] + cm2px(1)
cv2.putText(page, f"ArUco DICT_4X4_50 id=0 - side {MARKER_CM:.1f} cm", (x0 - cm2px(2), txt_y),
            cv2.FONT_HERSHEY_SIMPLEX, 1.4, 0, 3)
cv2.putText(page, "Print at 100% (Actual size). Measure the black square after printing.",
            (cm2px(1.5), txt_y + cm2px(1)), cv2.FONT_HERSHEY_SIMPLEX, 1.1, 0, 2)
# Thước kiểm tra 10 cm
ry = txt_y + cm2px(2.5)
cv2.line(page, (cm2px(5.5), ry), (cm2px(15.5), ry), 0, 4)
for i in range(11):
    x = cm2px(5.5 + i)
    cv2.line(page, (x, ry - (30 if i % 5 == 0 else 15)), (x, ry), 0, 3)
cv2.putText(page, "10 cm", (cm2px(9.8), ry + cm2px(0.8)), cv2.FONT_HERSHEY_SIMPLEX, 1.2, 0, 2)

out = Path("reports"); out.mkdir(exist_ok=True)
cv2.imwrite(str(out / "aruco_marker_A4.png"), page)
print(f"Đã tạo {out / 'aruco_marker_A4.png'} - in ở tỉ lệ 100%")
