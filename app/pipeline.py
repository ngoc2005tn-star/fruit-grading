"""Pipeline xử lý ảnh / khung hình: định vị quả -> loại quả -> chất lượng -> kích cỡ -> cấp thương mại.

Hai chế độ:
  analyze(bytes)        - 1 ảnh tĩnh (chất lượng cao, có ảnh minh họa)
  analyze_frame(bytes)  - 1 khung hình webcam/video (nhanh, dùng cho màn hình giám sát dây chuyền)

Tách riêng khỏi main.py để kiểm thử được mà không cần chạy web server.
"""
import base64
import io
import sys
import time
from pathlib import Path

import cv2
import numpy as np
import yaml
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from size_estimation import detect_marker, estimate_size, find_reference, segment_fruit  # noqa: E402

FRUIT_VI = {"apple": "Táo", "banana": "Chuối", "mango": "Xoài", "tomato": "Cà chua"}
GRADE_VI = {"grade1": "Grade 1 – Tốt", "grade2": "Grade 2 – Trung bình", "grade3": "Grade 3 – Kém"}
SIZE_VI = {"small": "Nhỏ", "medium": "Vừa", "large": "Lớn"}
MEASURE_VI = {"length": "Chiều dài", "width": "Đường kính"}
NO_MARKER = np.array([[0, 0], [2, 0], [2, 2], [0, 2]], np.float32)   # "marker giả" khi ảnh không có marker
MIN_AREA, MAX_AREA = 0.01, 0.70     # vùng quả hợp lệ: 1% - 70% diện tích khung hình


def load_config():
    return yaml.safe_load(open(ROOT / "configs" / "config.yaml", encoding="utf-8"))


def pad_square(im, out=320):
    """Đệm thành hình vuông bằng màu viền ảnh rồi thu về out x out (giống lúc tạo dữ liệu huấn luyện)."""
    a = np.asarray(im)
    border = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    fill = tuple(int(v) for v in np.median(border, axis=0))
    w, h = im.size
    side = max(w, h)
    canvas = Image.new("RGB", (side, side), fill)
    canvas.paste(im, ((side - w) // 2, (side - h) // 2))
    return canvas.resize((out, out), Image.LANCZOS)


def bbox_of(mask):
    ys, xs = np.nonzero(mask)
    return (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())) if len(xs) else None


def crop_box(pil_img, box, margin=0.15):
    x0, y0, x1, y1 = box
    mx, my = int((x1 - x0) * margin), int((y1 - y0) * margin)
    w, h = pil_img.size
    return pil_img.crop((max(0, x0 - mx), max(0, y0 - my), min(w, x1 + mx), min(h, y1 + my)))


def norm_box(box, w, h):
    x0, y0, x1, y1 = box
    return [round(x0 / w, 4), round(y0 / h, 4), round(x1 / w, 4), round(y1 / h, 4)]


def region_contrast(bgr, mask, px=160):
    """Khác biệt màu (Lab) giữa vùng tìm được và nền viền ảnh - thấp nghĩa là khung hình không có quả."""
    h, w = bgr.shape[:2]
    s = px / max(h, w)
    lab = cv2.cvtColor(cv2.resize(bgr, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA),
                       cv2.COLOR_BGR2LAB).astype(np.float32)
    m = cv2.resize(mask, (lab.shape[1], lab.shape[0]), interpolation=cv2.INTER_NEAREST) > 0
    if m.sum() < 5:
        return 0.0
    border = np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])
    return float(np.linalg.norm(lab[m].mean(0) - np.median(border, axis=0)))


def to_jpeg_b64(bgr, max_side=900):
    h, w = bgr.shape[:2]
    s = min(1.0, max_side / max(h, w))
    if s < 1:
        bgr = cv2.resize(bgr, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", bgr, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode()


def thumb_b64(pil_img, side=112):
    t = pil_img.copy()
    t.thumbnail((side, side))
    buf = io.BytesIO()
    t.save(buf, format="JPEG", quality=78)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def decode(image_bytes):
    try:
        pil = ImageOps.exif_transpose(Image.open(io.BytesIO(image_bytes))).convert("RGB")
    except Exception:
        raise ValueError("Không đọc được ảnh. Hãy dùng ảnh JPG hoặc PNG.")
    return pil, cv2.cvtColor(np.asarray(pil), cv2.COLOR_RGB2BGR)


class TorchClassifier:
    """Bọc 1 checkpoint best.pt do train.py lưu."""
    def __init__(self, path):
        import torch
        from torchvision import transforms
        from predict_folder import build_arch
        self.torch = torch
        ckpt = torch.load(path, map_location="cpu")
        self.classes = ckpt["classes"]
        self.arch = ckpt["model"]
        self.size = ckpt.get("image_size", 224)
        self.model = build_arch(ckpt["model"], len(self.classes))
        self.model.load_state_dict(ckpt["state_dict"])
        self.model.eval()
        torch.set_num_threads(max(1, min(4, torch.get_num_threads())))
        self.tfm = transforms.Compose([transforms.Resize((self.size, self.size)), transforms.ToTensor(),
                                       transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225])])

    def __call__(self, pil_square):
        with self.torch.no_grad():
            prob = self.torch.softmax(self.model(self.tfm(pil_square).unsqueeze(0)), 1)[0].tolist()
        return dict(zip(self.classes, prob))


class FruitGrader:
    """Giữ 2 bộ phân loại (loại quả, chất lượng). Phần định vị / đo / phân cấp nằm ở api_v1.py."""
    def __init__(self, fruit_clf=None, grade_clf=None, cfg=None):
        self.cfg = cfg or load_config()
        a = self.cfg["app"]
        self.fruit_clf = fruit_clf or TorchClassifier(ROOT / a["fruit_model"])
        self.grade_clf = grade_clf or TorchClassifier(ROOT / a["grade_model"])

    def classify(self, pil_crop):
        square = pad_square(pil_crop)
        return self.fruit_clf(square), self.grade_clf(square)
