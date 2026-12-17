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
  python src/size_estimation.py --image anh.jpg --fruit apple --debug ket_qua.jpg [--reference card|aruco|auto]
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
    reference: str = ""              # card | aruco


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


# ------------------------------------------------------------------ 1b. thẻ chuẩn ID-1 (thẻ ngân hàng 85,6 x 53,98 mm)
CARD_MM = (85.6, 53.98)


def _card_candidates(small):
    """Sinh các mặt nạ ứng viên: vùng kín giữa các đường biên (Canny), vùng khác màu nền, ngưỡng Otsu."""
    gray = cv2.GaussianBlur(cv2.cvtColor(small, cv2.COLOR_BGR2GRAY), (5, 5), 0)
    k3 = np.ones((3, 3), np.uint8)
    out = []
    # (a) các vùng liền mạch bị bao bởi đường biên: lòng thẻ đồng màu nên thành một vùng riêng,
    #     kể cả khi nền có vân (gỗ, vải) làm đường biên ngoài bị nối với biên nền.
    # biên tính trên cả 3 kênh màu Lab: thẻ xanh trên nền xám có độ sáng gần bằng nhau nhưng khác màu
    chans = [cv2.GaussianBlur(ch, (5, 5), 0) for ch in cv2.split(cv2.cvtColor(small, cv2.COLOR_BGR2LAB))]
    for i in (1, 2):   # kênh màu a, b có biên độ nhỏ: khuếch đại cố định x2.5 quanh 128
        chans[i] = cv2.convertScaleAbs(chans[i], alpha=2.5, beta=-128 * 1.5)
    for lo, hi in [(10, 30), (25, 75), (50, 150)]:
        e = np.zeros_like(gray)
        for ch in chans:
            e |= cv2.Canny(ch, lo, hi)
        e = cv2.dilate(e, k3, iterations=2)
        # nối các khe hở trên đường biên (góc bo, vệt phản quang) để lòng thẻ thành vùng kín
        e = cv2.morphologyEx(e, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
        n, lab, stats, _ = cv2.connectedComponentsWithStats(255 - e, connectivity=4)
        for i in range(1, n):
            if stats[i, cv2.CC_STAT_AREA] > 400:
                x, y, w, h = stats[i, :4]
                m = (lab[y:y + h, x:x + w] == i).astype(np.uint8) * 255
                out.append((m, (x, y), 2))   # 2 = bù độ dày đường biên đã nới (px mỗi phía)
        out.append((e, (0, 0), 0))
    # (b) vùng khác màu so với nền (lấy màu viền ảnh làm nền)
    lab = cv2.cvtColor(small, cv2.COLOR_BGR2LAB).astype(np.float32)
    border = np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])
    dist = cv2.normalize(np.linalg.norm(lab - np.median(border, axis=0), axis=2), None, 0, 255,
                         cv2.NORM_MINMAX).astype(np.uint8)
    _, blob = cv2.threshold(cv2.GaussianBlur(dist, (5, 5), 0), 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    out.append((cv2.morphologyEx(blob, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)), (0, 0), 0))
    for inv in (False, True):
        _, b = cv2.threshold(gray, 0, 255, (cv2.THRESH_BINARY_INV if inv else cv2.THRESH_BINARY) + cv2.THRESH_OTSU)
        out.append((b, (0, 0), 0))
    return out


def refine_card(img, rect, s, card_mm=CARD_MM, tol=0.08, search_px=6):
    """Tinh chỉnh 4 cạnh thẻ về đúng chỗ màu đổi mạnh nhất trên ảnh gốc. Cần bước này vì ứng viên lấy từ đường biên
    Canny đã nới dày nên to hơn thẻ thật vài px mỗi phía, làm px/mm bị lệch. Trả về (4 góc, rect) - giữ nguyên
    kết quả thô nếu tinh chỉnh không đáng tin. s = tỉ lệ thu nhỏ đã dùng khi tìm thẻ."""
    box = cv2.boxPoints(rect).astype(np.float32)
    center = box.mean(axis=0)
    blur = cv2.GaussianBlur(img, (0, 0), max(0.8, 0.6 / s))
    half = search_px / s
    offs = np.linspace(-half, half, 4 * search_px + 1)
    lines = []
    for i in range(4):
        p, q = box[i], box[(i + 1) % 4]
        d = (q - p) / max(np.linalg.norm(q - p), 1e-6)
        nrm = np.array([-d[1], d[0]])
        if np.dot(nrm, (p + q) / 2 - center) < 0:
            nrm = -nrm
        base = p + np.linspace(0.15, 0.85, 48)[:, None] * (q - p)      # bỏ 2 đầu vì góc thẻ bo tròn
        grid = base[:, None, :] + offs[None, :, None] * nrm            # (48 điểm, các độ lệch, xy)
        prof = cv2.remap(blur, grid[..., 0].astype(np.float32), grid[..., 1].astype(np.float32), cv2.INTER_LINEAR,
                         borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
        grad = np.linalg.norm(prof[:, 2:] - prof[:, :-2], axis=2)
        pos = offs[1:-1][grad.argmax(axis=1)]
        keep = np.abs(pos - np.median(pos)) <= 1.5 / s                 # loại điểm bám nhầm hoa văn, bóng đổ
        if keep.sum() < 16:
            return box, rect
        vx, vy, x0, y0 = cv2.fitLine((base + pos[:, None] * nrm)[keep].astype(np.float32),
                                     cv2.DIST_HUBER, 0, 0.01, 0.01).ravel()
        lines.append(np.cross([x0, y0, 1.0], [x0 + vx, y0 + vy, 1.0]))
    pts = []
    for i in range(4):                                                 # góc i = giao của cạnh i-1 và cạnh i
        c = np.cross(lines[i - 1], lines[i])
        if abs(c[2]) < 1e-9:
            return box, rect
        pts.append(c[:2] / c[2])
    pts = np.array(pts, np.float32)
    side = [float(np.linalg.norm(pts[i] - pts[(i + 1) % 4])) for i in range(4)]
    a, b = (side[0] + side[2]) / 2, (side[1] + side[3]) / 2
    ratio_dev = abs((max(a, b) / max(min(a, b), 1e-6)) / (card_mm[0] / card_mm[1]) - 1)
    if ratio_dev > tol or np.abs(pts - box).max() > 2 * half:
        return box, rect
    return pts, (tuple(float(v) for v in pts.mean(axis=0)), (a, b), rect[2])


def detect_card(img, card_mm=CARD_MM, tol=0.08, work_px=1000):
    """Tìm hình chữ nhật có tỉ lệ cạnh ~1,586 (thẻ chuẩn ID-1). Trả về (4 góc float32 theo ảnh gốc, minAreaRect)
    hoặc None. Chọn theo độ "đầy" hình chữ nhật, độ lồi và độ khớp tỉ lệ: quả tròn/xoài (elip, độ đầy ~0,79)
    và chuối (tỉ lệ > 2) tự bị loại. Không phát hiện được khi thẻ cùng màu nền hoặc bị quả che."""
    h, w = img.shape[:2]
    s = min(1.0, work_px / max(h, w))
    small = cv2.resize(img, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA) if s < 1 else img.copy()
    img_area = small.shape[0] * small.shape[1]
    target = card_mm[0] / card_mm[1]
    best = None
    for m, (ox, oy), grow in _card_candidates(small):
        mode = cv2.RETR_LIST if grow == 0 and (ox, oy) == (0, 0) and m.dtype == np.uint8 and m.mean() < 60 else cv2.RETR_EXTERNAL
        cnts, _ = cv2.findContours(m, mode, cv2.CHAIN_APPROX_SIMPLE)
        for c in cnts:
            a = cv2.contourArea(c)
            if not (0.004 * img_area < a < 0.45 * img_area):
                continue
            (cx, cy), (rw, rh), ang = cv2.minAreaRect(c)
            if min(rw, rh) < 18:
                continue
            rw, rh = rw + 2 * grow, rh + 2 * grow
            ratio = max(rw, rh) / min(rw, rh)
            dev = abs(ratio / target - 1)
            fill = a / ((rw - 2 * grow) * (rh - 2 * grow))
            hull = cv2.contourArea(cv2.convexHull(c))
            if dev > tol or fill < 0.9 or a / max(hull, 1) < 0.96:
                continue
            score = fill * (1 - dev) * np.sqrt(a)
            if best is None or score > best[0]:
                best = (score, ((cx + ox, cy + oy), (rw, rh), ang))
    if best is None:
        return None
    (cx, cy), (rw, rh), ang = best[1]
    rect = ((cx / s, cy / s), (rw / s, rh / s), ang)
    return refine_card(img, rect, s, card_mm, tol)


def card_scale(rect, card_mm=CARD_MM):
    """px/mm từ hai cạnh của thẻ; tilt = độ lệch tỉ lệ cạnh so với 1,586 (dấu hiệu chụp nghiêng)."""
    long_px, short_px = max(rect[1]), min(rect[1])
    ppm = (long_px / card_mm[0] + short_px / card_mm[1]) / 2
    tilt = abs((long_px / short_px) / (card_mm[0] / card_mm[1]) - 1)
    return float(ppm), float(tilt)


def find_reference(img, cfg, kind=None):
    """Tìm vật chuẩn theo cấu hình: "card" (mặc định theo đề cương), "aruco", hoặc "auto" (ArUco trước, rồi thẻ).
    Trả về dict(kind, pts, px_per_mm, tilt, size_mm) hoặc None."""
    kind = kind or cfg.get("reference", "card")
    if kind in ("aruco", "auto"):
        pts = detect_marker(img, cfg.get("aruco_dict", "DICT_4X4_50"))
        if pts is not None:
            ppm, tilt = marker_scale(pts, cfg["marker_mm"])
            return dict(kind="aruco", pts=pts, px_per_mm=ppm, tilt=tilt, size_mm=[cfg["marker_mm"], cfg["marker_mm"]])
    if kind in ("card", "auto"):
        card_mm = tuple(cfg.get("card_mm", CARD_MM))
        found = detect_card(img, card_mm)
        if found is not None:
            pts, rect = found
            ppm, tilt = card_scale(rect, card_mm)
            return dict(kind="card", pts=pts, px_per_mm=ppm, tilt=tilt, size_mm=list(card_mm))
    return None


REF_NAME = {"card": "thẻ chuẩn (thẻ ngân hàng 85,6 × 53,98 mm)", "aruco": "marker ArUco", "auto": "vật chuẩn"}


def marker_scale(pts, marker_mm):
    sides = [np.linalg.norm(pts[i] - pts[(i + 1) % 4]) for i in range(4)]
    tilt = (max(sides) - min(sides)) / np.mean(sides)
    return float(np.mean(sides) / marker_mm), float(tilt)


# ------------------------------------------------------------------ 2. tách vùng quả
def segment_fruit(img, marker_pts, work_px=640, margin=0.35):
    """margin: lề quanh vật chuẩn bị loại khỏi vùng quả, tính theo cạnh vật chuẩn
    (0.35 cho marker in trên giấy có viền trắng; nhỏ hơn cho thẻ)."""
    h, w = img.shape[:2]
    s = work_px / max(h, w)
    small = cv2.resize(img, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA)
    mk = (marker_pts * s).astype(np.int32)
    sh, sw = small.shape[:2]

    # vùng cấm: marker + lề trắng quanh marker (giấy in)
    forbid = np.zeros((sh, sw), np.uint8)
    cv2.fillConvexPoly(forbid, mk, 255)
    side = np.linalg.norm(mk[0] - mk[1])
    forbid = cv2.dilate(forbid, np.ones((3, 3), np.uint8), iterations=max(3, int(side * margin)))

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


def estimate_size(img, fruit, cfg, debug_path=None, pts=None, seg=None, ref=None):
    """ref: kết quả find_reference đã tính sẵn; pts: góc marker ArUco đã tính sẵn (tương thích bản cũ);
    seg: (mask, contour) đã tính sẵn - để khỏi tính lại."""
    if ref is None and pts is not None:
        ppm, tl = marker_scale(pts, cfg["marker_mm"])
        ref = dict(kind="aruco", pts=pts, px_per_mm=ppm, tilt=tl)
    if ref is None:
        ref = find_reference(img, cfg)
    if ref is None:
        return SizeResult(False, f"Không tìm thấy {REF_NAME.get(cfg.get('reference', 'card'), 'vật chuẩn')} trong ảnh.")
    pts, px_per_mm, tilt = ref["pts"], ref["px_per_mm"], ref["tilt"]
    mask, cnt = seg if seg is not None else segment_fruit(img, pts, margin=0.35 if ref["kind"] == "aruco" else 0.06)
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
                     name, classify(fruit, value, cfg), ref["kind"])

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
    ap.add_argument("--reference", default=None, choices=["card", "aruco", "auto"], help="loại vật chuẩn (mặc định theo config)")
    a = ap.parse_args()
    img = cv2.imread(a.image)
    if img is None:
        raise SystemExit(f"Không đọc được ảnh {a.image}")
    cfg = load_size_cfg(a.config)
    if a.reference:
        cfg["reference"] = a.reference
    r = estimate_size(img, a.fruit, cfg, a.debug)
    print(json.dumps(asdict(r), ensure_ascii=False, indent=2))
