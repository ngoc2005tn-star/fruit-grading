"""API v1 của FruitGrade AI (theo hợp đồng trong bản thiết kế).

  GET    /api/v1/health                 trạng thái dịch vụ, mô hình
  GET    /api/v1/config                 cấu hình phân cấp mặc định + thông tin đồ án
  GET    /api/v1/models                 mô hình đang dùng + số liệu thực nghiệm (đọc từ outputs/)
  GET    /api/v1/models/{run}/confusion ảnh confusion matrix của một lần huấn luyện
  POST   /api/v1/analyze                phân tích 1 ảnh (multipart: image, reference_type?, marker_size_mm?, grading_profile?)
                                        reference_type: card (thẻ ngân hàng 85,6×53,98 mm) | aruco | none
  GET    /api/v1/history                lịch sử đã lưu
  POST   /api/v1/history                lưu một kết quả phân tích ({"analysis_id": ...})
  GET    /api/v1/history/{id}/image     ảnh đã lưu của một bản ghi
  DELETE /api/v1/history/{id}           xóa một bản ghi
"""
import copy
import csv
import io
import json
import math
import random
import threading
import time
from collections import OrderedDict
from datetime import datetime, timezone
from pathlib import Path

import cv2
import numpy as np
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, Response

from app.pipeline import (NO_MARKER, ROOT, bbox_of, crop_box, decode, estimate_size,
                          find_reference, segment_fruit)

REF_TYPES = ("card", "aruco", "none")
REF_LABEL = {"card": "thẻ chuẩn (thẻ ngân hàng)", "aruco": "marker ArUco"}

FRUITS = ["apple", "banana", "mango", "tomato"]
ROUND = {"apple", "tomato"}                     # quả tròn: báo đường kính; quả dài: chiều dài + chiều rộng
HIST_DIR = ROOT / "data" / "history"
HIST_FILE = HIST_DIR / "history.jsonl"


# ============================================================ tiện ích
def now_iso():
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def new_id():
    return "FR" + datetime.now().strftime("%y%m%d%H%M%S") + f"{random.randint(0, 99):02d}"


def color_name(h, s, v):
    """Tên màu theo HSV (OpenCV: H 0-179)."""
    if v < 50:
        return "Tối / thâm"
    if s < 40:
        return "Nhạt / trắng xám"
    deg = h * 2
    if deg < 12 or deg >= 340:
        return "Đỏ"
    if deg < 22:
        return "Đỏ cam"
    if deg < 40:
        return "Cam / nâu" if v < 140 else "Cam"
    if deg < 62:
        return "Vàng"
    if deg < 80:
        return "Vàng xanh"
    if deg < 160:
        return "Xanh lá"
    if deg < 290:
        return "Xanh lam / tím"
    return "Đỏ tím"


def appearance(bgr, mask, cnt):
    """Đặc trưng ngoại quan tính trực tiếp từ vùng quả (xử lý ảnh, không phải mô hình học sâu)."""
    if mask is None or cnt is None:
        return {"color": None, "color_hex": None, "shape": None, "aspect_ratio": None, "defect_percent": None}
    h, w = mask.shape[:2]
    s = min(1.0, 400 / max(h, w))
    small = cv2.resize(bgr, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA)
    m = cv2.resize(mask, (small.shape[1], small.shape[0]), interpolation=cv2.INTER_NEAREST) > 0
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)[m]
    rgb = cv2.cvtColor(small, cv2.COLOR_BGR2RGB)[m]
    if len(hsv) < 20:
        return {"color": None, "color_hex": None, "shape": None, "aspect_ratio": None, "defect_percent": None}
    # màu chủ đạo: trung vị của các điểm đủ bão hòa (tránh vùng phản quang)
    sat = hsv[hsv[:, 1] > 40]
    hh, ss, vv = np.median(sat if len(sat) > 20 else hsv, axis=0)
    r, g, b = np.median(rgb, axis=0).astype(int)
    (_, _), (rw, rh), _ = cv2.minAreaRect(cnt)
    ar = max(rw, rh) / max(1.0, min(rw, rh))
    area = cv2.contourArea(cnt)
    circ = 4 * np.pi * area / max(1.0, cv2.arcLength(cnt, True) ** 2)
    shape = "Tròn đều" if ar < 1.15 and circ > 0.8 else "Hơi thuôn" if ar < 1.5 else "Thuôn dài"
    return {"color": color_name(hh, ss, vv), "color_hex": f"#{r:02x}{g:02x}{b:02x}", "shape": shape,
            "aspect_ratio": round(float(ar), 2), "circularity": round(float(circ), 2),
            "defect_percent": None}   # mô hình hiện tại không phân đoạn khuyết điểm


def polygon_of(cnt, max_points=120):
    if cnt is None:
        return None
    eps = 0.002 * cv2.arcLength(cnt, True)
    approx = cv2.approxPolyDP(cnt, eps, True).reshape(-1, 2)
    if len(approx) > max_points:
        approx = approx[np.linspace(0, len(approx) - 1, max_points).astype(int)]
    return approx.astype(int).tolist()


# ============================================================ lịch sử
class History:
    def __init__(self):
        self.lock = threading.Lock()
        self.pending = OrderedDict()          # kết quả vừa phân tích, chờ người dùng bấm "Lưu"

    def remember(self, result, image_jpeg):
        with self.lock:
            self.pending[result["id"]] = (result, image_jpeg)
            while len(self.pending) > 50:
                self.pending.popitem(last=False)

    def _read(self):
        if not HIST_FILE.exists():
            return []
        rows = []
        for ln in HIST_FILE.read_text(encoding="utf-8").splitlines():
            try:
                rows.append(json.loads(ln))
            except Exception:
                pass
        return rows

    def save(self, analysis_id):
        with self.lock:
            item = self.pending.get(analysis_id)
            if item is None:
                raise KeyError("Không tìm thấy kết quả phân tích (máy chủ đã khởi động lại?). Hãy phân tích lại ảnh.")
            if any(r["id"] == analysis_id for r in self._read()):
                return next(r for r in self._read() if r["id"] == analysis_id)
            result, jpeg = item
            HIST_DIR.mkdir(parents=True, exist_ok=True)
            (HIST_DIR / f"{analysis_id}.jpg").write_bytes(jpeg)
            rec = dict(result, saved_at=now_iso())
            with open(HIST_FILE, "a", encoding="utf-8") as fh:
                fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
            return rec

    def list(self):
        with self.lock:
            return self._read()[::-1]

    def delete(self, rid):
        with self.lock:
            rows = self._read()
            keep = [r for r in rows if r["id"] != rid]
            if len(keep) == len(rows):
                raise KeyError("Không tìm thấy bản ghi.")
            HIST_FILE.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in keep), encoding="utf-8")
            (HIST_DIR / f"{rid}.jpg").unlink(missing_ok=True)


# ============================================================ số liệu mô hình (đọc từ kết quả huấn luyện thật)
def read_run(outputs, run):
    d = outputs / run
    if not (d / "summary.json").exists():
        return None
    s = json.loads((d / "summary.json").read_text(encoding="utf-8"))
    out = {"run": run, **{k: s.get(k) for k in ["task", "model", "aug", "image_size", "seed", "n_classes", "classes",
                                                  "params", "file_mb", "best_val_f1", "test_acc", "test_macro_f1",
                                                  "test_macro_f1_tta", "cpu_latency_ms", "epochs_run"]}}
    if (d / "history.csv").exists():
        with open(d / "history.csv", encoding="utf-8") as fh:
            out["history"] = [{k: (float(v) if k not in ("phase",) else v) for k, v in r.items()} for r in csv.DictReader(fh)]
    if (d / "test_report.txt").exists():
        per = []
        for ln in (d / "test_report.txt").read_text(encoding="utf-8").splitlines():
            p = ln.split()
            if len(p) == 5 and p[0] in (s.get("classes") or []):
                per.append({"class": p[0], "precision": float(p[1]), "recall": float(p[2]), "f1": float(p[3]), "support": int(p[4])})
        out["per_class"] = per
    out["has_confusion"] = (d / "confusion_matrix.png").exists()
    return out


def check_profile(profile):
    """Kiểm tra grading_profile người dùng gửi lên; ValueError -> HTTP 400 thay vì lỗi 500 khi đang phân tích."""
    def number(v):
        return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    if not isinstance(profile, dict):
        raise ValueError("grading_profile phải là một đối tượng JSON.")
    if "min_confidence" in profile and not (number(profile["min_confidence"]) and 0 <= profile["min_confidence"] <= 1):
        raise ValueError("min_confidence phải là số từ 0 đến 1.")
    th = profile.get("thresholds_mm")
    if th is not None:
        if not isinstance(th, dict):
            raise ValueError("thresholds_mm phải là một đối tượng JSON.")
        for f, v in th.items():
            if not (isinstance(v, list) and len(v) == 2 and all(number(x) for x in v) and 0 < v[0] < v[1]):
                raise ValueError(f"Ngưỡng kích cỡ của {f} phải là [nhỏ, lớn] với 0 < nhỏ < lớn.")
    return profile


def build_router(grader, cfg):
    r = APIRouter(prefix="/api/v1")
    hist = History()
    outputs = ROOT / cfg["app"].get("outputs_dir", "outputs")
    max_bytes = int(cfg["app"]["max_upload_mb"] * 1024 * 1024)
    infer_lock = threading.Lock()

    def model_list():
        out = []
        for key, task, path, run in [("fruit", "Nhận diện loại quả", cfg["app"]["fruit_model"], cfg["app"].get("fruit_run")),
                                     ("grade", "Đánh giá chất lượng ngoại quan", cfg["app"]["grade_model"], cfg["app"].get("grade_run"))]:
            clf = grader.fruit_clf if key == "fruit" else grader.grade_clf
            out.append({"id": f"{key}:{Path(path).stem}", "task": task, "file": path,
                        "architecture": getattr(clf, "arch", None), "input_size": getattr(clf, "size", None),
                        "classes": list(getattr(clf, "classes", [])), "run": run,
                        "metrics": read_run(outputs, run) if run else None})
        return out

    # ------------------------------------------------------------ trạng thái, cấu hình
    @r.get("/health")
    def health():
        return {"status": "ok", "demo": False, "models_loaded": True, "time": now_iso(),
                "models": [m["id"] for m in model_list()], "max_upload_mb": cfg["app"]["max_upload_mb"]}

    @r.get("/config")
    def config():
        return {"project": cfg.get("project", {}), "grading": cfg["grading"], "fruits": FRUITS,
                "defaults": {"min_confidence": cfg["app"]["min_confidence"], "marker_size_mm": cfg["size"]["marker_mm"],
                             "reference_type": cfg["size"].get("reference", "card"),
                             "card_mm": cfg["size"].get("card_mm", [85.6, 53.98]),
                             "thresholds_mm": cfg["size"]["thresholds_mm"], "measure": cfg["size"]["measure"],
                             "max_upload_mb": cfg["app"]["max_upload_mb"]}}

    @r.get("/models")
    def models():
        comparison = []
        if outputs.exists():
            for p in sorted(outputs.glob("*/summary.json")):
                m = read_run(outputs, p.parent.name)
                if m:
                    m.pop("history", None)
                    comparison.append(m)
        split = None
        lab = ROOT / cfg["app"].get("labels_csv", "")
        if lab.is_file():
            with open(lab, encoding="utf-8") as fh:
                rows = list(csv.DictReader(fh))
            split = {}
            for row in rows:
                k = (row["split"], row["fruit"], row["grade"])
                split[k] = split.get(k, 0) + 1
            split = [{"split": a, "fruit": b, "grade": c, "n": n} for (a, b, c), n in sorted(split.items())]
        # kiểm thử trên ảnh ngoài tập huấn luyện (src/predict_folder.py -> reports/external*/report.txt)
        external = []
        for rp in sorted((ROOT / "reports").glob("external*/report.txt")):
            txt = rp.read_text(encoding="utf-8")
            head = next((ln for ln in txt.splitlines() if "Accuracy" in ln), "")
            acc = n = None
            for part in head.split("|"):
                if "Accuracy" in part:
                    acc = float(part.split(":")[1])
                if "Số ảnh" in part:
                    n = int(part.split(":")[1])
            per = []
            for ln in txt.splitlines():
                q = ln.split()
                if len(q) == 5 and q[0] in FRUITS:
                    per.append({"class": q[0], "precision": float(q[1]), "recall": float(q[2]), "f1": float(q[3]), "support": int(q[4])})
            external.append({"name": rp.parent.name, "tta": "TTA: True" in head, "accuracy": acc, "n_images": n, "per_class": per})
        return {"models": model_list(), "comparison": comparison, "dataset_split": split, "external_tests": external}

    @r.get("/models/{run}/confusion")
    def confusion(run: str):
        p = (outputs / run / "confusion_matrix.png").resolve()
        if outputs.resolve() not in p.parents or not p.exists():
            raise HTTPException(404, "Không có confusion matrix cho lần huấn luyện này.")
        return FileResponse(p, media_type="image/png")

    # ------------------------------------------------------------ phân tích
    def analyze_sync(data, marker_mm, profile, ref_type=None):
        t0 = time.perf_counter()
        pil, bgr = decode(data)
        H, W = bgr.shape[:2]
        scfg = copy.deepcopy(cfg["size"])
        if marker_mm:
            scfg["marker_mm"] = float(marker_mm)
        min_conf = float(profile.get("min_confidence", cfg["app"]["min_confidence"]))
        for f, th in (profile.get("thresholds_mm") or {}).items():
            if f in scfg["thresholds_mm"] and isinstance(th, list) and len(th) == 2 and th[0] < th[1]:
                scfg["thresholds_mm"][f] = [float(th[0]), float(th[1])]
        warnings = []

        # vật chuẩn: mặc định theo config (thẻ ngân hàng); marker_size_mm = 0 giữ nghĩa cũ "không dùng"
        ref_type = ref_type or ("none" if marker_mm == 0 else scfg.get("reference", "card"))
        if ref_type == "auto":
            ref_type = "card"
        ref = find_reference(bgr, scfg, "auto" if ref_type == "card" else ref_type) if ref_type != "none" else None
        marker = ref["pts"] if ref is not None else None
        margin = 0.35 if ref is not None and ref["kind"] == "aruco" else 0.06
        mask, cnt = segment_fruit(bgr, marker if marker is not None else NO_MARKER, margin=margin)
        box = bbox_of(mask) if mask is not None else None
        if box and not (0.01 <= (mask > 0).mean() <= 0.85):
            box, mask, cnt = None, None, None
            warnings.append("Không tách được rõ vùng quả; kết quả nhận diện dựa trên toàn bộ ảnh.")
        crop = crop_box(pil, box) if box else pil
        with infer_lock:
            fp, gp = grader.classify(crop)
        fruit = max(fp, key=fp.get)
        qgrade = max(gp, key=gp.get)
        conf = float(fp[fruit])

        # đo kích thước - chỉ khi có vật chuẩn (đã hiệu chuẩn)
        calibrated, meas, size_class = False, {"length": None, "width": None, "diameter": None}, None
        if ref is None:
            if ref_type != "none":
                warnings.append(f"Không tìm thấy {REF_LABEL[ref_type]} trong ảnh nên chưa đo được kích thước thực tế."
                                + (" Đặt thẻ nằm phẳng, không bị quả che, trên nền khác màu thẻ." if ref_type == "card" else ""))
        elif mask is not None:
            res = estimate_size(bgr, fruit, scfg, ref=ref, seg=(mask, cnt))
            if res.ok:
                calibrated = True
                size_class = res.size_class
                k = res.measure_mm / (res.length_mm if res.measure_name == "length" else res.width_mm or 1)
                if fruit in ROUND:
                    meas["diameter"] = round(res.width_mm * k, 1)
                else:
                    meas["length"], meas["width"] = round(res.length_mm * k, 1), round(res.width_mm * k, 1)
                if res.message:
                    warnings.append(res.message + " Nên chụp lại vuông góc.")
            else:
                warnings.append(res.message)

        # phân cấp + giải thích
        g = cfg["grading"]
        reasons = []
        ok_type = conf >= min_conf
        reasons.append({"criterion": "Nhận diện loại quả", "passed": ok_type,
                        "detail": f"Độ tin cậy {conf:.0%} {'≥' if ok_type else '<'} ngưỡng {min_conf:.0%}"})
        qnum = qgrade[-1]
        reasons.append({"criterion": "Ngoại quan (mô hình chất lượng)", "passed": qnum == "1",
                        "detail": f"Mô hình đánh giá Grade {qnum} ({gp[qgrade]:.0%})"
                                  + {"1": " – ngoại quan tốt", "2": " – có khuyết điểm nhẹ / độ chín chưa đều",
                                     "3": " – nhiều khuyết điểm quan sát được"}[qnum]})
        if calibrated:
            lo, hi = scfg["thresholds_mm"][fruit]
            v = meas["diameter"] if fruit in ROUND else meas["length"]
            name = "Đường kính" if fruit in ROUND else "Chiều dài"
            reasons.append({"criterion": "Kích thước", "passed": size_class != "small",
                            "detail": f"{name} {v:.0f} mm → {'Nhỏ' if size_class == 'small' else 'Vừa' if size_class == 'medium' else 'Lớn'}"
                                      f" (Nhỏ < {lo:.0f} mm ≤ Vừa < {hi:.0f} mm ≤ Lớn)"})
        else:
            reasons.append({"criterion": "Kích thước", "passed": None, "detail": "Chưa hiệu chuẩn – không xét tiêu chí kích thước"})
        grade = (g["rules"][qgrade][size_class] if calibrated else g["no_size"][qgrade]) if ok_type else None
        if not ok_type:
            warnings.append("Độ tin cậy nhận diện thấp – chưa đủ dữ liệu để phân cấp. Hãy chụp lại rõ hơn, một quả, đủ sáng.")

        rid = new_id()
        obj = {"id": "obj-1", "fruit_type": fruit, "confidence": round(conf, 4),
               "class_probs": {k: round(float(v), 4) for k, v in fp.items()},
               "bbox": list(box) if box else None, "segmentation_polygon": polygon_of(cnt) if box else None,
               "calibrated": calibrated, "measurement_mm": meas, "size_class": size_class,
               "appearance": appearance(bgr, mask, cnt) if box else appearance(bgr, None, None),
               "quality": {"grade": qgrade, "confidence": round(float(gp[qgrade]), 4),
                           "probs": {k: round(float(v), 4) for k, v in gp.items()}},
               "grade": grade, "grade_reasons": reasons}
        result = {"id": rid, "created_at": now_iso(), "model_id": "fruit:fruit_model+grade:grade_model",
                  "inference_ms": round((time.perf_counter() - t0) * 1000), "image_width": W, "image_height": H,
                  "marker": {"detected": marker is not None,
                             "type": ref["kind"] if ref is not None else (None if ref_type == "none" else ref_type),
                             "size_mm": scfg["marker_mm"] if (ref["kind"] if ref else ref_type) == "aruco"
                             else list(scfg.get("card_mm", [85.6, 53.98])),
                             "label": (f"Marker {scfg['marker_mm']:g} mm" if ref["kind"] == "aruco"
                                       else "Thẻ chuẩn 85,6 × 53,98 mm") if ref is not None else None,
                             "px_per_mm": round(ref["px_per_mm"], 3) if ref is not None else None,
                             "corners": [[round(float(x), 1) for x in p] for p in marker] if marker is not None else None},
                  "objects": [obj], "warnings": warnings}
        # ảnh lưu kèm (cạnh dài 800 px) cho lịch sử
        s = min(1.0, 800 / max(H, W))
        small = cv2.resize(bgr, (int(W * s), int(H * s)), interpolation=cv2.INTER_AREA) if s < 1 else bgr
        jpeg = cv2.imencode(".jpg", small, [cv2.IMWRITE_JPEG_QUALITY, 85])[1].tobytes()
        hist.remember(result, jpeg)
        return result

    @r.post("/analyze")
    async def analyze(image: UploadFile = File(...), model_id: str = Form(None), reference_type: str = Form(None),
                      marker_size_mm: float = Form(None), grading_profile: str = Form(None)):
        data = await image.read()
        if not data:
            raise HTTPException(400, "Chưa có ảnh.")
        if len(data) > max_bytes:
            raise HTTPException(413, f"Ảnh vượt quá {cfg['app']['max_upload_mb']} MB.")
        try:
            profile = json.loads(grading_profile) if grading_profile else {}
        except json.JSONDecodeError:
            raise HTTPException(400, "grading_profile không phải JSON hợp lệ.")
        try:
            check_profile(profile)
        except ValueError as e:
            raise HTTPException(400, str(e))
        if marker_size_mm is not None and not (0 <= marker_size_mm <= 1000):
            raise HTTPException(400, "Kích thước marker không hợp lệ.")
        if reference_type is not None and reference_type not in REF_TYPES:
            raise HTTPException(400, "reference_type phải là card, aruco hoặc none.")
        try:
            return await run_in_threadpool(analyze_sync, data, marker_size_mm, profile, reference_type)
        except ValueError as e:
            raise HTTPException(400, str(e))

    # ------------------------------------------------------------ lịch sử
    @r.get("/history")
    def history_list():
        return hist.list()

    @r.post("/history")
    def history_save(body: dict):
        try:
            return hist.save(str(body.get("analysis_id", "")))
        except KeyError as e:
            raise HTTPException(404, str(e.args[0]))

    @r.get("/history/{rid}/image")
    def history_image(rid: str):
        p = (HIST_DIR / f"{rid}.jpg").resolve()
        if HIST_DIR.resolve() not in p.parents or not p.exists():
            raise HTTPException(404, "Không có ảnh.")
        return FileResponse(p, media_type="image/jpeg")

    @r.delete("/history/{rid}")
    def history_delete(rid: str):
        try:
            hist.delete(rid)
        except KeyError as e:
            raise HTTPException(404, str(e.args[0]))
        return {"ok": True}

    return r
