"""Kiểm thử mô hình trên một thư mục ảnh ngoài tập huấn luyện (PI 4.2).

Cấu trúc thư mục đầu vào: mỗi loại quả một thư mục con, tên thư mục là nhãn thật
    data/external/Fruit_Dataset/Apple/*.jpg, Banana/*.jpg, Mango/*.jpg, Tomato/*.jpg
(các thư mục có tên không khớp loại quả của mô hình, ví dụ Documentation, sẽ bị bỏ qua)

Chạy (CPU là đủ):
  python src/predict_folder.py --data data/external/Fruit_Dataset \
      --ckpt outputs/fruit_mobilenet_v3_large/best.pt \
      --grade_ckpt outputs/grade_mobilenet_v3_large/best.pt --tta

Kết quả trong reports/external/:
  predictions.csv       - từng ảnh: nhãn thật, dự đoán, độ tin cậy (+ cấp chất lượng dự đoán nếu có grade_ckpt)
  report.txt            - precision/recall/F1 theo loại quả
  confusion_matrix.png  - ma trận nhầm lẫn
  errors.png            - lưới các ảnh bị nhận sai (nhãn thật -> dự đoán, độ tin cậy)
  grade_distribution.csv- phân bố cấp chất lượng dự đoán theo loại quả (chỉ để tham khảo, không có nhãn thật)
"""
import argparse
import time
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from PIL import Image, ImageOps
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
from torchvision import models, transforms

IMG_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}
MEAN, STD = [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]
ALIASES = {"apples": "apple", "bananas": "banana", "mangoes": "mango", "mangos": "mango",
           "tomatoes": "tomato", "papayas": "papaya"}


# ------------------------------------------------------------------ mô hình (không tải trọng số ImageNet)
def build_arch(name, n):
    if name == "mobilenet_v3_small":
        m = models.mobilenet_v3_small(weights=None); m.classifier[3] = nn.Linear(m.classifier[3].in_features, n)
    elif name == "mobilenet_v3_large":
        m = models.mobilenet_v3_large(weights=None); m.classifier[3] = nn.Linear(m.classifier[3].in_features, n)
    elif name == "efficientnet_b0":
        m = models.efficientnet_b0(weights=None); m.classifier[1] = nn.Linear(m.classifier[1].in_features, n)
    elif name == "resnet50":
        m = models.resnet50(weights=None); m.fc = nn.Linear(m.fc.in_features, n)
    elif name == "simple_cnn":
        from train import SimpleCNN
        m = SimpleCNN(n)
    else:
        raise ValueError(name)
    return m


def load_model(path):
    ckpt = torch.load(path, map_location="cpu")
    m = build_arch(ckpt["model"], len(ckpt["classes"]))
    m.load_state_dict(ckpt["state_dict"]); m.eval()
    return m, ckpt["classes"], ckpt.get("image_size", 224)


# ------------------------------------------------------------------ tiền xử lý giống lúc huấn luyện
def pad_square(im):
    """Đệm thành hình vuông bằng màu viền ảnh (giống resize_images.py)."""
    a = np.asarray(im)
    border = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    fill = tuple(int(v) for v in np.median(border, axis=0))
    w, h = im.size
    side = max(w, h)
    canvas = Image.new("RGB", (side, side), fill)
    canvas.paste(im, ((side - w) // 2, (side - h) // 2))
    return canvas.resize((320, 320), Image.LANCZOS)


def load_image(path):
    return pad_square(ImageOps.exif_transpose(Image.open(path)).convert("RGB"))


@torch.no_grad()
def predict(model, x, tta):
    if not tta:
        return torch.softmax(model(x), 1)
    views = [x, torch.flip(x, [3]), torch.flip(x, [2]), torch.rot90(x, 1, [2, 3]), torch.rot90(x, 3, [2, 3])]
    return torch.stack([torch.softmax(model(v), 1) for v in views]).mean(0)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--ckpt", default="outputs/fruit_mobilenet_v3_large/best.pt")
    ap.add_argument("--grade_ckpt", default=None)
    ap.add_argument("--out", default="reports/external")
    ap.add_argument("--tta", action="store_true", help="trung bình dự đoán trên 5 bản lật/xoay")
    ap.add_argument("--batch", type=int, default=16)
    args = ap.parse_args()

    out = Path(args.out); out.mkdir(parents=True, exist_ok=True)
    model, classes, size = load_model(args.ckpt)
    gmodel, gclasses = (None, None)
    if args.grade_ckpt:
        gmodel, gclasses, _ = load_model(args.grade_ckpt)
    tfm = transforms.Compose([transforms.Resize((size, size)), transforms.ToTensor(), transforms.Normalize(MEAN, STD)])

    items = []
    for d in sorted(Path(args.data).iterdir()):
        if not d.is_dir():
            continue
        label = ALIASES.get(d.name.lower(), d.name.lower())
        if label not in classes:
            print(f"Bỏ qua thư mục '{d.name}' (không phải loại quả của mô hình)")
            continue
        items += [(p, label) for p in sorted(d.rglob("*")) if p.suffix.lower() in IMG_EXT]
    if not items:
        raise SystemExit("Không tìm thấy ảnh. Kiểm tra --data (mỗi loại quả một thư mục con).")
    print(f"{len(items)} ảnh | lớp của mô hình: {classes} | TTA: {args.tta}")

    rows, t0 = [], time.perf_counter()
    for i in range(0, len(items), args.batch):
        chunk = items[i:i + args.batch]
        x = torch.stack([tfm(load_image(p)) for p, _ in chunk])
        prob = predict(model, x, args.tta)
        gprob = predict(gmodel, x, args.tta) if gmodel else None
        for j, (p, label) in enumerate(chunk):
            k = int(prob[j].argmax())
            r = dict(file=str(p.relative_to(args.data)), true=label, pred=classes[k],
                     confidence=round(float(prob[j, k]), 4))
            for c, v in zip(classes, prob[j].tolist()):
                r[f"p_{c}"] = round(v, 4)
            if gmodel:
                g = int(gprob[j].argmax())
                r["pred_grade"], r["grade_conf"] = gclasses[g], round(float(gprob[j, g]), 4)
            rows.append(r)
    ms = (time.perf_counter() - t0) / len(items) * 1000
    df = pd.DataFrame(rows)
    df.to_csv(out / "predictions.csv", index=False)

    labels_present = [c for c in classes if c in set(df.true)]
    report = classification_report(df.true, df.pred, labels=labels_present, digits=4, zero_division=0)
    acc = accuracy_score(df.true, df.pred)
    summary = (f"Ảnh ngoài tập huấn luyện: {args.data}\nSố ảnh: {len(df)} | Accuracy: {acc:.4f} | "
               f"TTA: {args.tta} | Thời gian CPU trung bình: {ms:.1f} ms/ảnh (gồm đọc ảnh)\n\n{report}")
    (out / "report.txt").write_text(summary, encoding="utf-8")
    print(summary)

    # ma trận nhầm lẫn (hàng: nhãn thật có trong dữ liệu, cột: mọi lớp của mô hình)
    cm = confusion_matrix(df.true, df.pred, labels=classes)
    keep = [i for i, c in enumerate(classes) if c in labels_present]
    cm = cm[keep]
    fig, ax = plt.subplots(figsize=(1.3 * len(classes) + 2, 1.1 * len(keep) + 1.5))
    ax.imshow(cm, cmap="Blues")
    ax.set_xticks(range(len(classes))); ax.set_xticklabels(classes, rotation=30, ha="right")
    ax.set_yticks(range(len(keep))); ax.set_yticklabels(labels_present)
    for i in range(cm.shape[0]):
        for j in range(cm.shape[1]):
            ax.text(j, i, cm[i, j], ha="center", va="center", color="white" if cm[i, j] > cm.max() / 2 else "black")
    ax.set_xlabel("Dự đoán"); ax.set_ylabel("Thực tế"); ax.set_title(f"Ảnh ngoài tập huấn luyện (Acc {acc:.1%})")
    plt.tight_layout(); plt.savefig(out / "confusion_matrix.png", dpi=180); plt.close()

    err = df[df.true != df.pred]
    print(f"\nSố ảnh nhận sai: {len(err)}")
    if len(err):
        n = min(len(err), 24); cols = 6; rws = (n + cols - 1) // cols
        fig, axes = plt.subplots(rws, cols, figsize=(cols * 2.3, rws * 2.6))
        for a in np.atleast_1d(axes).ravel():
            a.axis("off")
        for a, r in zip(np.atleast_1d(axes).ravel(), err.head(n).itertuples()):
            a.imshow(load_image(Path(args.data) / r.file))
            a.set_title(f"{r.true} → {r.pred}\n{r.confidence:.0%} | {Path(r.file).name}", fontsize=8, color="#C62828")
        plt.tight_layout(); plt.savefig(out / "errors.png", dpi=150); plt.close()
        print(err[["file", "true", "pred", "confidence"]].to_string(index=False))

    if gmodel:
        gd = df.pivot_table(index="true", columns="pred_grade", values="file", aggfunc="count", fill_value=0)
        gd.to_csv(out / "grade_distribution.csv")
        print("\nPhân bố cấp chất lượng dự đoán (tham khảo, không có nhãn thật):\n", gd)
    print(f"\nĐã lưu kết quả vào {out.resolve()}")


if __name__ == "__main__":
    main()
