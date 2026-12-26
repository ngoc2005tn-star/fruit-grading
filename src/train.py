"""Bước 2: Huấn luyện mô hình (chạy trên Kaggle GPU hoặc máy cá nhân).

Ví dụ:
  python src/train.py --task fruit --model mobilenet_v3_large \
      --raw_dir /kaggle/input/afruitdb --labels /kaggle/working/processed/labels.csv \
      --out /kaggle/working/outputs

Kết quả trong thư mục --out/<task>_<model>/:
  best.pt               - trọng số tốt nhất (theo macro-F1 trên tập val)
  history.csv           - loss/acc/F1 từng epoch (vẽ biểu đồ cho Chương 3)
  test_report.txt       - classification report trên tập test
  confusion_matrix.png  - ma trận nhầm lẫn trên tập test
  summary.json          - số tham số, kích thước file, thời gian suy luận CPU...
"""
import argparse
import io
import json
import os
import random
import time
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
import yaml
from PIL import Image, ImageFilter
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score
from torch.utils.data import ConcatDataset, DataLoader, Dataset
from torchvision import models, transforms

IMAGENET_MEAN, IMAGENET_STD = [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]


def set_seed(seed):
    random.seed(seed); np.random.seed(seed); torch.manual_seed(seed); torch.cuda.manual_seed_all(seed)


# ---------------------------------------------------------------- dữ liệu
def make_label_column(df, task):
    if task == "fruit":
        return df["fruit"]
    if task == "grade":
        return df["grade"]
    if task == "joint":
        return df["fruit"] + "__" + df["grade"]
    raise ValueError(task)


class FruitDataset(Dataset):
    def __init__(self, df, root, class_to_idx, tfm):
        self.paths = [os.path.join(root, p) for p in df["path"]]
        self.labels = [class_to_idx[c] for c in df["label"]]
        self.tfm = tfm

    def __len__(self):
        return len(self.paths)

    def __getitem__(self, i):
        img = Image.open(self.paths[i]).convert("RGB")
        return self.tfm(img), self.labels[i]


class CutoutDataset(FruitDataset):
    """Cấu hình E: tách quả khỏi nền (mặt nạ do make_masks.py tạo) rồi cắt sát và thay nền, để mô hình học
    quả thay vì học nền/cỡ khung của bộ dữ liệu. Ảnh không có mặt nạ thì dùng ảnh gốc.
    mode: "random" (huấn luyện: trộn ảnh gốc, cắt sát, thay nền) | "white" (kiểm định: cắt sát, nền trắng)."""
    def __init__(self, df, root, class_to_idx, tfm, mask_dir, mode="random"):
        super().__init__(df, root, class_to_idx, tfm)
        self.masks = [os.path.join(mask_dir, os.path.splitext(p)[0] + ".png") for p in df["path"]]
        self.mode = mode

    def __getitem__(self, i):
        img, rand = Image.open(self.paths[i]).convert("RGB"), self.mode == "random"
        if not os.path.exists(self.masks[i]) or (rand and random.random() < 0.35):
            return self.tfm(rotate_fill(img) if rand else img), self.labels[i]
        a, m = np.asarray(img), Image.open(self.masks[i]).convert("L")
        x0, y0, x1, y1 = m.getbbox()
        if not rand or random.random() < 0.75:
            if rand:    # bào bớt hoặc nới nhẹ mép để mô hình không bám vào viền cắt
                m = m.filter(random.choice([ImageFilter.MinFilter(3), ImageFilter.MaxFilter(3), ImageFilter.GaussianBlur(1)]))
            w = np.asarray(m, np.float32)[..., None] / 255
            bg = random_background(a.shape) if rand else np.full(a.shape, 255, np.float32)
            a = (a * w + bg * (1 - w)).astype(np.uint8)
        k = random.uniform(0.0, 0.45) if rand else 0.03
        mx, my = int((x1 - x0) * k), int((y1 - y0) * k)
        img = Image.fromarray(a[max(0, y0 - my):y1 + my, max(0, x0 - mx):x1 + mx])
        side = max(img.size)
        sq = Image.new("RGB", (side, side), border_color(img))
        sq.paste(img, ((side - img.width) // 2, (side - img.height) // 2))
        return self.tfm(rotate_fill(sq) if rand else sq), self.labels[i]


def border_color(img):
    a = np.asarray(img)
    return tuple(int(v) for v in np.median(np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]]), axis=0))


def rotate_fill(img):
    """Xoay tự do, góc trống tô bằng màu nền (tránh góc đen giả)."""
    return img.rotate(random.uniform(0, 360), Image.BILINEAR, fillcolor=border_color(img))


def random_background(shape):
    """Nền trắng (40%), xám/be gần trung tính (40%) hoặc màu bất kỳ (20%), có chuyển sắc nhẹ."""
    h, w, _ = shape
    u = random.random()
    if u < 0.4:
        return np.full(shape, random.choice([255, 255, 250, 240]), np.float32)
    c = np.random.uniform(40, 245) + np.random.uniform(-18, 18, 3) if u < 0.8 else np.random.uniform(0, 255, 3)
    ramp = np.linspace(-1, 1, w)[None, :, None] * random.uniform(-25, 25) + \
        np.linspace(-1, 1, h)[:, None, None] * random.uniform(-25, 25)
    return np.clip(c + ramp + np.random.normal(0, random.uniform(0, 8), (h, w, 1)), 0, 255).astype(np.float32)


class RandomJPEG:
    """Nén JPEG chất lượng ngẫu nhiên - mô phỏng ảnh gửi qua Zalo/Messenger."""
    def __init__(self, q=(50, 90), p=0.3):
        self.q, self.p = q, p

    def __call__(self, img):
        if random.random() >= self.p:
            return img
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=random.randint(*self.q))
        buf.seek(0)
        return Image.open(buf).convert("RGB")


class RandomDownUp:
    """Giảm độ phân giải rồi phóng lại - mô phỏng ảnh chụp từ xa / camera kém."""
    def __init__(self, scale=(0.35, 0.7), p=0.2):
        self.scale, self.p = scale, p

    def __call__(self, img):
        if random.random() >= self.p:
            return img
        w, h = img.size
        s = random.uniform(*self.scale)
        return img.resize((max(8, int(w * s)), max(8, int(h * s))), Image.BILINEAR).resize((w, h), Image.BILINEAR)


class RandomWhiteBalance:
    """Nhân mỗi kênh R, G, B với hệ số 0,9-1,1 - mô phỏng cân bằng trắng của các camera khác nhau."""
    def __init__(self, r=0.1, p=0.3):
        self.r, self.p = r, p

    def __call__(self, img):
        if random.random() >= self.p:
            return img
        a = np.asarray(img).astype(np.float32) * np.array([random.uniform(1 - self.r, 1 + self.r) for _ in range(3)])
        return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


class AddGaussianNoise:
    """Nhiễu Gaussian trên tensor - mô phỏng ảnh thiếu sáng."""
    def __init__(self, std=(0.01, 0.05), p=0.2):
        self.std, self.p = std, p

    def __call__(self, t):
        if random.random() >= self.p:
            return t
        return (t + torch.randn_like(t) * random.uniform(*self.std)).clamp(0, 1)


# Các cấu hình tăng cường dữ liệu cho thí nghiệm loại trừ (ablation):
#   A: cơ bản (vòng 1)  B: + hình học mạnh  C: + mô phỏng ảnh điện thoại  D: C + MixUp (xử lý trong vòng lặp)
#   E: C + cắt sát và thay nền (CutoutDataset, cần mặt nạ từ make_masks.py) - dành cho nhận diện loại quả
AUG_CHOICES = ["A", "B", "C", "D", "E"]


def build_transforms(size, aug="A"):
    if aug == "A":
        pre = [transforms.RandomResizedCrop(size, scale=(0.7, 1.0)),
               transforms.RandomHorizontalFlip(), transforms.RandomVerticalFlip(),
               transforms.RandomRotation(20),
               transforms.ColorJitter(0.2, 0.2, 0.15, 0.03)]
        post = []
    else:
        # Hình học mạnh: quả không có chiều cố định nên xoay tự do; màu chỉ chỉnh nhẹ (hue rất nhỏ)
        # vì màu sắc/độ chín quyết định cấp chất lượng.
        pre = [transforms.RandomResizedCrop(size, scale=(0.6, 1.0)),
               transforms.RandomHorizontalFlip(), transforms.RandomVerticalFlip(),
               transforms.RandomRotation(180),
               transforms.RandomApply([transforms.RandomAffine(0, translate=(0.1, 0.1), scale=(0.85, 1.15))], p=0.5),
               transforms.RandomPerspective(0.2, p=0.3),
               transforms.ColorJitter(0.25, 0.25, 0.1, 0.02)]
        if aug == "E":    # đã xoay ở CutoutDataset; đổi sáng/màu mạnh hơn vì loại quả không phụ thuộc độ chín
            pre = [transforms.RandomResizedCrop(size, scale=(0.65, 1.0), ratio=(0.85, 1.18)),
                   transforms.RandomHorizontalFlip(),
                   transforms.ColorJitter(0.45, 0.35, 0.35, 0.03)]
        post = []
        if aug in ("C", "D", "E"):
            pre += [RandomWhiteBalance(), RandomDownUp(),
                    transforms.RandomApply([transforms.GaussianBlur(5, (0.1, 2.0))], p=0.2),
                    RandomJPEG()]
            post = [AddGaussianNoise()]
    train_tfm = transforms.Compose(pre + [transforms.ToTensor()] + post +
                                   [transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD)])
    eval_tfm = transforms.Compose([
        transforms.Resize((size, size)),
        transforms.ToTensor(),
        transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
    ])
    return train_tfm, eval_tfm


# ---------------------------------------------------------------- mô hình
class SimpleCNN(nn.Module):
    """Mô hình nền (baseline) tự xây, huấn luyện từ đầu để so sánh với Transfer Learning."""
    def __init__(self, n):
        super().__init__()
        def block(i, o):
            return nn.Sequential(nn.Conv2d(i, o, 3, padding=1), nn.BatchNorm2d(o), nn.ReLU(), nn.MaxPool2d(2))
        self.features = nn.Sequential(block(3, 32), block(32, 64), block(64, 128), block(128, 256),
                                      nn.AdaptiveAvgPool2d(1))
        self.classifier = nn.Sequential(nn.Flatten(), nn.Dropout(0.3), nn.Linear(256, n))

    def forward(self, x):
        return self.classifier(self.features(x))


def build_model(name, n_classes):
    """Trả về (model, danh sách tham số của 'đầu' phân loại)."""
    if name == "simple_cnn":
        m = SimpleCNN(n_classes)
        return m, list(m.parameters())
    if name == "mobilenet_v3_small":
        m = models.mobilenet_v3_small(weights=models.MobileNet_V3_Small_Weights.IMAGENET1K_V1)
        m.classifier[3] = nn.Linear(m.classifier[3].in_features, n_classes)
        return m, list(m.classifier.parameters())
    if name == "mobilenet_v3_large":
        m = models.mobilenet_v3_large(weights=models.MobileNet_V3_Large_Weights.IMAGENET1K_V2)
        m.classifier[3] = nn.Linear(m.classifier[3].in_features, n_classes)
        return m, list(m.classifier.parameters())
    if name == "efficientnet_b0":
        m = models.efficientnet_b0(weights=models.EfficientNet_B0_Weights.IMAGENET1K_V1)
        m.classifier[1] = nn.Linear(m.classifier[1].in_features, n_classes)
        return m, list(m.classifier.parameters())
    if name == "resnet50":
        m = models.resnet50(weights=models.ResNet50_Weights.IMAGENET1K_V2)
        m.fc = nn.Linear(m.fc.in_features, n_classes)
        return m, list(m.fc.parameters())
    raise ValueError(name)


def set_backbone_trainable(model, head_params, trainable):
    head_ids = {id(p) for p in head_params}
    for p in model.parameters():
        if id(p) not in head_ids:
            p.requires_grad = trainable


# ---------------------------------------------------------------- huấn luyện / đánh giá
def run_epoch(model, loader, device, criterion, optimizer=None, mixup_alpha=0.0):
    train = optimizer is not None
    model.train(train)
    total_loss, ys, ps = 0.0, [], []
    with torch.set_grad_enabled(train):
        for x, y in loader:
            x, y = x.to(device), y.to(device)
            if train and mixup_alpha > 0:
                # MixUp: trộn tuyến tính 2 ảnh và 2 nhãn
                lam = float(np.random.beta(mixup_alpha, mixup_alpha))
                idx = torch.randperm(x.size(0), device=device)
                out = model(lam * x + (1 - lam) * x[idx])
                loss = lam * criterion(out, y) + (1 - lam) * criterion(out, y[idx])
            else:
                out = model(x)
                loss = criterion(out, y)
            if train:
                optimizer.zero_grad(); loss.backward(); optimizer.step()
            total_loss += loss.item() * x.size(0)
            ys += y.tolist(); ps += out.argmax(1).tolist()
    n = len(loader.dataset)
    return total_loss / n, accuracy_score(ys, ps), f1_score(ys, ps, average="macro"), ys, ps


@torch.no_grad()
def evaluate_tta(model, loader, device):
    """Test-Time Augmentation: trung bình xác suất trên ảnh gốc + 4 bản lật/xoay."""
    model.eval()
    ys, ps = [], []
    for x, y in loader:
        x = x.to(device)
        views = [x, torch.flip(x, [3]), torch.flip(x, [2]), torch.rot90(x, 1, [2, 3]), torch.rot90(x, 3, [2, 3])]
        prob = torch.stack([torch.softmax(model(v), 1) for v in views]).mean(0)
        ys += y.tolist(); ps += prob.argmax(1).cpu().tolist()
    return accuracy_score(ys, ps), f1_score(ys, ps, average="macro"), ys, ps


def save_confusion_matrix(ys, ps, classes, path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    cm = confusion_matrix(ys, ps, labels=list(range(len(classes))))
    fig, ax = plt.subplots(figsize=(max(5, len(classes) * 0.6), max(4, len(classes) * 0.5)))
    im = ax.imshow(cm, cmap="Blues")
    ax.set_xticks(range(len(classes))); ax.set_xticklabels(classes, rotation=45, ha="right")
    ax.set_yticks(range(len(classes))); ax.set_yticklabels(classes)
    for i in range(len(classes)):
        for j in range(len(classes)):
            ax.text(j, i, cm[i, j], ha="center", va="center",
                    color="white" if cm[i, j] > cm.max() / 2 else "black", fontsize=8)
    ax.set_xlabel("Dự đoán"); ax.set_ylabel("Thực tế"); fig.colorbar(im)
    fig.tight_layout(); fig.savefig(path, dpi=150); plt.close(fig)


def cpu_latency_ms(model, size, runs=30):
    model = model.to("cpu").eval()
    x = torch.randn(1, 3, size, size)
    with torch.no_grad():
        for _ in range(5):
            model(x)
        t = time.perf_counter()
        for _ in range(runs):
            model(x)
    return (time.perf_counter() - t) / runs * 1000


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default="configs/config.yaml")
    ap.add_argument("--task", default=None)
    ap.add_argument("--model", default=None)
    ap.add_argument("--raw_dir", default=None, help="thư mục gốc chứa ảnh (cột path trong labels.csv tính từ đây)")
    ap.add_argument("--labels", default=None)
    ap.add_argument("--out", default=None)
    ap.add_argument("--epochs_head", type=int, default=None)
    ap.add_argument("--epochs_finetune", type=int, default=None)
    ap.add_argument("--aug", default="A", choices=AUG_CHOICES, help="cấu hình tăng cường dữ liệu A/B/C/D/E")
    ap.add_argument("--masks", default="data/processed/masks", help="thư mục mặt nạ quả, dùng khi --aug E")
    ap.add_argument("--mixup_alpha", type=float, default=0.2, help="dùng khi --aug D")
    ap.add_argument("--image_size", type=int, default=None, help="ghi đè data.image_size (vd 320)")
    ap.add_argument("--seed", type=int, default=None, help="ghi đè seed (để lặp thí nghiệm)")
    ap.add_argument("--lr_finetune", type=float, default=None)
    ap.add_argument("--tag", default="", help="hậu tố thêm vào tên thư mục kết quả")
    ap.add_argument("--extra", default=None,
                    help="labels_extra.csv (từ prepare_extra.py): ảnh bổ sung chỉ thêm vào tập train")
    ap.add_argument("--extra_sources", default=None,
                    help="chỉ lấy các nguồn này, cách nhau dấu phẩy (vd fruitnet,fresh_rotten)")
    args = ap.parse_args()

    cfg = yaml.safe_load(open(args.config, encoding="utf-8"))
    tc = cfg["train"]
    task = args.task or tc["task"]
    model_name = args.model or tc["model"]
    raw_dir = args.raw_dir or cfg["data"]["raw_dir"]
    labels_csv = args.labels or cfg["data"]["labels_csv"]
    e_head = args.epochs_head if args.epochs_head is not None else tc["epochs_head"]
    e_ft = args.epochs_finetune if args.epochs_finetune is not None else tc["epochs_finetune"]
    size = args.image_size or cfg["data"]["image_size"]
    seed = cfg["seed"] if args.seed is None else args.seed
    if args.lr_finetune is not None:
        tc["lr_finetune"] = args.lr_finetune
    mixup = args.mixup_alpha if args.aug == "D" else 0.0
    # Tên thư mục giữ như vòng 1 khi dùng mặc định; thêm hậu tố khi đổi cấu hình
    suffix = ""
    if args.aug != "A" or args.image_size or args.seed is not None or args.lr_finetune is not None:
        suffix = f"_aug{args.aug}_s{size}_seed{seed}"
        if args.lr_finetune is not None:
            suffix += f"_lr{args.lr_finetune:g}"
    if args.extra and not args.tag:
        args.tag = "_extra" + (("-" + args.extra_sources.replace(",", "-")) if args.extra_sources else "")
    out_dir = Path(args.out or tc["output_dir"]) / f"{task}_{model_name}{suffix}{args.tag}"
    out_dir.mkdir(parents=True, exist_ok=True)

    set_seed(seed)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"Thiết bị: {device} | task={task} | model={model_name} | aug={args.aug} | size={size} | seed={seed}")

    df = pd.read_csv(labels_csv)
    n_extra = 0
    if args.extra:
        ex = pd.read_csv(args.extra)
        if args.extra_sources:
            ex = ex[ex.source.isin(args.extra_sources.split(","))]
        if task in ("grade", "joint"):
            ex = ex[ex.grade.notna() & (ex.grade.astype(str) != "")]   # Fruits-360 không có nhãn chất lượng
        ex = ex[ex.fruit.isin(df.fruit.unique())].assign(split="train")
        n_extra = len(ex)
        print(f"Thêm {n_extra} ảnh bổ sung vào train:", ex.groupby("source").size().to_dict())
        df = pd.concat([df, ex[[c for c in df.columns if c in ex.columns]]], ignore_index=True)
    df["label"] = make_label_column(df, task)
    classes = sorted(df["label"].unique())
    c2i = {c: i for i, c in enumerate(classes)}
    train_tfm, eval_tfm = build_transforms(size, args.aug)
    dl = lambda split, tfm, shuffle: DataLoader(
        FruitDataset(df[df.split == split], raw_dir, c2i, tfm), batch_size=tc["batch_size"],
        shuffle=shuffle, num_workers=tc["num_workers"], pin_memory=(device == "cuda"))
    train_dl, val_dl, test_dl = dl("train", train_tfm, True), dl("val", eval_tfm, False), dl("test", eval_tfm, False)
    if args.aug == "E":
        if not os.path.isdir(args.masks):
            raise SystemExit(f"Không thấy {args.masks}. Chạy src/make_masks.py trước.")
        kw = dict(batch_size=tc["batch_size"], num_workers=tc["num_workers"], pin_memory=(device == "cuda"))
        va = df[df.split == "val"]
        train_dl = DataLoader(CutoutDataset(df[df.split == "train"], raw_dir, c2i, train_tfm, args.masks), shuffle=True, **kw)
        # kiểm định trên cả ảnh gốc lẫn ảnh cắt sát nền trắng
        val_dl = DataLoader(ConcatDataset([FruitDataset(va, raw_dir, c2i, eval_tfm),
                                           CutoutDataset(va, raw_dir, c2i, eval_tfm, args.masks, "white")]), **kw)
    print(f"Số lớp: {len(classes)} | train={len(train_dl.dataset)} val={len(val_dl.dataset)} test={len(test_dl.dataset)}")

    weight = None
    if tc["class_weights"]:
        counts = df[df.split == "train"]["label"].value_counts().reindex(classes).values
        weight = torch.tensor(counts.sum() / (len(classes) * counts), dtype=torch.float).to(device)
    criterion = nn.CrossEntropyLoss(weight=weight, label_smoothing=tc["label_smoothing"])

    model, head_params = build_model(model_name, len(classes))
    model.to(device)

    history, best_f1, best_score, bad_epochs = [], -1.0, -float("inf"), 0
    from_scratch = model_name == "simple_cnn"
    phases = [("finetune", e_head + e_ft, tc["lr_head"])] if from_scratch else \
             [("head", e_head, tc["lr_head"]), ("finetune", e_ft, tc["lr_finetune"])]

    epoch_no = 0
    for phase, n_epochs, lr in phases:
        if not from_scratch:
            set_backbone_trainable(model, head_params, trainable=(phase == "finetune"))
        params = [p for p in model.parameters() if p.requires_grad]
        opt = torch.optim.AdamW(params, lr=lr, weight_decay=tc["weight_decay"])
        sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=max(1, n_epochs))
        bad_epochs = 0
        for _ in range(n_epochs):
            epoch_no += 1
            t0 = time.time()
            tr_loss, tr_acc, tr_f1, _, _ = run_epoch(model, train_dl, device, criterion, opt, mixup)
            va_loss, va_acc, va_f1, _, _ = run_epoch(model, val_dl, device, criterion)
            sched.step()
            history.append(dict(epoch=epoch_no, phase=phase, train_loss=tr_loss, train_acc=tr_acc, train_f1=tr_f1,
                                val_loss=va_loss, val_acc=va_acc, val_f1=va_f1, sec=time.time() - t0))
            print(f"[{phase}] epoch {epoch_no:02d} | train loss {tr_loss:.3f} acc {tr_acc:.3f} | "
                  f"val loss {va_loss:.3f} acc {va_acc:.3f} F1 {va_f1:.3f} | {time.time() - t0:.0f}s")
            # E: F1 trên val dễ bão hòa ở 1,0 nên dùng thêm val loss để phân định
            score = va_f1 - 0.05 * va_loss if args.aug == "E" else va_f1
            if score > best_score:
                best_score, best_f1, bad_epochs = score, va_f1, 0
                torch.save({"model": model_name, "task": task, "classes": classes, "image_size": size, "aug": args.aug,
                            "state_dict": model.state_dict()}, out_dir / "best.pt")
            else:
                bad_epochs += 1
                if phase == "finetune" and bad_epochs >= tc["early_stopping_patience"]:
                    print("Early stopping."); break
            pd.DataFrame(history).to_csv(out_dir / "history.csv", index=False)

    # Đánh giá trên tập test bằng trọng số tốt nhất
    ckpt = torch.load(out_dir / "best.pt", map_location=device)
    model.load_state_dict(ckpt["state_dict"])
    _, te_acc, te_f1, ys, ps = run_epoch(model, test_dl, device, criterion)
    report = classification_report(ys, ps, labels=list(range(len(classes))), target_names=classes, digits=4)
    print("\n=== TEST ===\n" + report)
    (out_dir / "test_report.txt").write_text(report, encoding="utf-8")
    save_confusion_matrix(ys, ps, classes, out_dir / "confusion_matrix.png")
    tta_acc, tta_f1, _, _ = evaluate_tta(model, test_dl, device)
    print(f"TTA (5 góc nhìn): acc {tta_acc:.4f} | macro-F1 {tta_f1:.4f}")

    summary = dict(task=task, model=model_name, aug=args.aug, image_size=size, seed=seed, n_extra=n_extra,
                   lr_finetune=tc["lr_finetune"], n_classes=len(classes), classes=classes,
                   params=sum(p.numel() for p in model.parameters()),
                   file_mb=round(os.path.getsize(out_dir / "best.pt") / 2**20, 2),
                   epochs_run=len(history), best_val_f1=best_f1, test_acc=te_acc, test_macro_f1=te_f1,
                   test_acc_tta=tta_acc, test_macro_f1_tta=tta_f1,
                   cpu_latency_ms=round(cpu_latency_ms(model, size), 1))
    json.dump(summary, open(out_dir / "summary.json", "w", encoding="utf-8"), indent=2, ensure_ascii=False)
    print(json.dumps(summary, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
