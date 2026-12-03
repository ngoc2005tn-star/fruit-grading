"""Mô-đun ước lượng kích cỡ trái cây từ ảnh có marker ArUco.

Quy trình:
  1. Phát hiện marker ArUco -> tỉ lệ pixel/mm (marker cạnh đã biết, mặc định 50 mm)
     + kiểm tra ảnh có bị chụp nghiêng (4 cạnh marker chênh lệch nhiều).
  2. Tách vùng quả: mặt nạ ban đầu theo độ bão hòa màu + khác biệt so với màu nền
     -> tinh chỉnh bằng GrabCut -> chọn vùng lớn nhất không chạm marker.
  3. Đo bằng hình chữ nhật xoay nhỏ nhất (minAreaRect):
       - chiều dài = cạnh dài (chuối, xoài đo theo chiều dài)
       - đường kính = cạnh ngắn (táo, cà chua đo theo đường kính ngang)
  4. Hiệu chỉnh tuyến tính (nếu đã hiệu chuẩn bằng eval_size.py) -> phân lớp Nhỏ/Vừa/Lớn theo ngưỡng từng loại.

Dùng thử với 1 ảnh:
  python src/size_estimation.py --image anh.jpg --fruit apple --debug ket_qua.jpg
"""
import argparse
import json
from dataclasses import asdict, dataclass
from pathlib import Path

import cv2
import numpy as np
import yaml

ARUCO_DICTS = {"DICT_4X4_50": cv2.aruco.DICT_4X4_50, "DICT_5X5_50": cv2.aruco.DICT_5X5_50}


@dataclass
class SizeResult:
    ok: bool
    message: str = ""
    px_per_mm: float = 0.0
    tilt_ratio: float = 0.0          # chênh lệch cạnh marker (0 = chụp thẳng)
    length_mm: float = 0.0           # cạnh dài của vùng quả
    width_mm: float = 0.0            # cạnh ngắn của vùng quả
    area_cm2: float = 0.0
    measure_mm: float = 0.0          # giá trị dùng để phân lớp (đã hiệu chỉnh)
    measure_name: str = ""
    size_class: str = ""             # small | medium | large


def load_size_cfg(path="configs/config.yaml"):
    return yaml.safe_load(open(path, encoding="utf-8"))["size"]


# ------------------------------------------------------------------ 1. marker
def detect_marker(img, dict_name="DICT_4X4_50"):
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    detector = cv2.aruco.ArucoDetector(cv2.aruco.getPredefinedDictionary(ARUCO_DICTS[dict_name]),
                                       cv2.aruco.DetectorParameters())
    corners, ids, _ = detector.detectMarkers(gray)
    if ids is None or len(ids) == 0:
        return None
    # lấy marker lớn nhất
    c = max(corners, key=lambda c: cv2.contourArea(c.reshape(-1, 2).astype(np.float32)))
    pts = c.reshape(4, 2).astype(np.float32)
    # tinh chỉnh góc tới mức dưới pixel
    pts = cv2.cornerSubPix(gray, pts.reshape(-1, 1, 2), (5, 5), (-1, -1),
                           (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.01)).reshape(4, 2)
    return pts


def marker_scale(pts, marker_mm):
    sides = [np.linalg.norm(pts[i] - pts[(i + 1) % 4]) for i in range(4)]
    tilt = (max(sides) - min(sides)) / np.mean(sides)
    return float(np.mean(sides) / marker_mm), float(tilt)


# ------------------------------------------------------------------ 2. tách vùng quả
def segment_fruit(img, marker_pts, work_px=640):
    h, w = img.shape[:2]
    s = work_px / max(h, w)
    small = cv2.resize(img, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA)
    mk = (marker_pts * s).astype(np.int32)
    sh, sw = small.shape[:2]

    # vùng cấm: marker + lề trắng quanh marker (giấy in)
    forbid = np.zeros((sh, sw), np.uint8)
    cv2.fillConvexPoly(forbid, mk, 255)
    side = np.linalg.norm(mk[0] - mk[1])
    forbid = cv2.dilate(forbid, np.ones((3, 3), np.uint8), iterations=max(3, int(side * 0.35)))

    # màu nền = trung vị viền ảnh (trong không gian Lab)
    lab = cv2.cvtColor(small, cv2.COLOR_BGR2LAB).astype(np.float32)
    border = np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])
    bg = np.median(border, axis=0)
    dist = np.linalg.norm(lab - bg, axis=2)
    sat = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)[:, :, 1].astype(np.float32)
    score = cv2.normalize(dist, None, 0, 255, cv2.NORM_MINMAX) * 0.6 + sat * 0.4
    score = cv2.GaussianBlur(score.astype(np.uint8), (5, 5), 0)
    _, init = cv2.threshold(score, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    init[forbid > 0] = 0

    # khởi tạo GrabCut: lõi vùng init = chắc chắn quả, viền ảnh + marker = chắc chắn nền
    gc = np.full((sh, sw), cv2.GC_PR_BGD, np.uint8)
    gc[init > 0] = cv2.GC_PR_FGD
    core = cv2.erode(init, np.ones((5, 5), np.uint8), iterations=3)
    gc[core > 0] = cv2.GC_FGD
    gc[forbid > 0] = cv2.GC_BGD
    gc[:3, :] = gc[-3:, :] = cv2.GC_BGD
    gc[:, :3] = gc[:, -3:] = cv2.GC_BGD
    if (gc == cv2.GC_FGD).sum() > 0:
        bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
        cv2.grabCut(small, gc, None, bgd, fgd, 5, cv2.GC_INIT_WITH_MASK)
        mask = np.where((gc == cv2.GC_FGD) | (gc == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    else:
        mask = init
    mask[forbid > 0] = 0
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))

    cnts, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not cnts:
        return None, None
    cnt = max(cnts, key=cv2.contourArea)
    if cv2.contourArea(cnt) < 0.005 * sh * sw:
        return None, None
    full_mask = np.zeros((sh, sw), np.uint8)
    cv2.drawContours(full_mask, [cnt], -1, 255, -1)
    full_mask = cv2.resize(full_mask, (w, h), interpolation=cv2.INTER_NEAREST)
    cnt_full = (cnt.astype(np.float32) / s).astype(np.int32)
    return full_mask, cnt_full


# ------------------------------------------------------------------ 3-4. đo và phân lớp
def classify(fruit, value_mm, cfg):
    small_max, large_min = cfg["thresholds_mm"][fruit]
    return "small" if value_mm < small_max else ("large" if value_mm >= large_min else "medium")


def estimate_size(img, fruit, cfg, debug_path=None):
    pts = detect_marker(img, cfg.get("aruco_dict", "DICT_4X4_50"))
    if pts is None:
        return SizeResult(False, "Không tìm thấy vật chuẩn (marker ArUco) trong ảnh.")
    px_per_mm, tilt = marker_scale(pts, cfg["marker_mm"])
    mask, cnt = segment_fruit(img, pts)
    if mask is None:
        return SizeResult(False, "Không tách được vùng quả.", px_per_mm, tilt)

    (cx, cy), (rw, rh), ang = cv2.minAreaRect(cnt)
    length_mm, width_mm = max(rw, rh) / px_per_mm, min(rw, rh) / px_per_mm
    area_cm2 = cv2.contourArea(cnt) / px_per_mm ** 2 / 100

    name = cfg["measure"][fruit]            # "length" hoặc "width"
    raw = length_mm if name == "length" else width_mm
    a, b = cfg.get("correction", {}).get(fruit, [1.0, 0.0])
    value = a * raw + b

    msg = ""
    if tilt > cfg.get("max_tilt", 0.08):
        msg = f"Ảnh có vẻ chụp nghiêng (lệch {tilt * 100:.0f}%), kết quả đo có thể kém chính xác."
    res = SizeResult(True, msg, px_per_mm, tilt, length_mm, width_mm, area_cm2, value,
                     name, classify(fruit, value, cfg))

    if debug_path:
        vis = img.copy()
        overlay = vis.copy(); overlay[mask > 0] = (0, 200, 0)
        vis = cv2.addWeighted(overlay, 0.35, vis, 0.65, 0)
        cv2.polylines(vis, [pts.astype(np.int32)], True, (255, 0, 0), 3)
        box = cv2.boxPoints(((cx, cy), (rw, rh), ang)).astype(np.int32)
        cv2.polylines(vis, [box], True, (0, 0, 255), 3)
        t = max(1.0, img.shape[1] / 1000)
        cv2.putText(vis, f"{fruit}: {name}={value:.1f} mm ({res.size_class})", (20, int(50 * t)),
                    cv2.FONT_HERSHEY_SIMPLEX, t, (0, 0, 255), int(2 * t))
        cv2.imwrite(str(debug_path), vis)
    return res


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--image", required=True)
    ap.add_argument("--fruit", required=True, choices=["apple", "banana", "mango", "tomato"])
    ap.add_argument("--config", default="configs/config.yaml")
    ap.add_argument("--debug", default=None, help="lưu ảnh minh họa kết quả đo")
    a = ap.parse_args()
    img = cv2.imread(a.image)
    if img is None:
        raise SystemExit(f"Không đọc được ảnh {a.image}")
    r = estimate_size(img, a.fruit, load_size_cfg(a.config), a.debug)
    print(json.dumps(asdict(r), ensure_ascii=False, indent=2))
