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
from PIL import Image
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score
from torch.utils.data import DataLoader, Dataset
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


def build_transforms(size):
    train_tfm = transforms.Compose([
        transforms.RandomResizedCrop(size, scale=(0.7, 1.0)),
        transforms.RandomHorizontalFlip(),
        transforms.RandomVerticalFlip(),
        transforms.RandomRotation(20),
        transforms.ColorJitter(0.2, 0.2, 0.15, 0.03),
        transforms.ToTensor(),
        transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
    ])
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
def run_epoch(model, loader, device, criterion, optimizer=None):
    train = optimizer is not None
    model.train(train)
    total_loss, ys, ps = 0.0, [], []
    with torch.set_grad_enabled(train):
        for x, y in loader:
            x, y = x.to(device), y.to(device)
            out = model(x)
            loss = criterion(out, y)
            if train:
                optimizer.zero_grad(); loss.backward(); optimizer.step()
            total_loss += loss.item() * x.size(0)
            ys += y.tolist(); ps += out.argmax(1).tolist()
    n = len(loader.dataset)
    return total_loss / n, accuracy_score(ys, ps), f1_score(ys, ps, average="macro"), ys, ps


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
    args = ap.parse_args()

    cfg = yaml.safe_load(open(args.config, encoding="utf-8"))
    tc = cfg["train"]
    task = args.task or tc["task"]
    model_name = args.model or tc["model"]
    raw_dir = args.raw_dir or cfg["data"]["raw_dir"]
    labels_csv = args.labels or cfg["data"]["labels_csv"]
    e_head = args.epochs_head if args.epochs_head is not None else tc["epochs_head"]
    e_ft = args.epochs_finetune if args.epochs_finetune is not None else tc["epochs_finetune"]
    size = cfg["data"]["image_size"]
    out_dir = Path(args.out or tc["output_dir"]) / f"{task}_{model_name}"
    out_dir.mkdir(parents=True, exist_ok=True)

    set_seed(cfg["seed"])
    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"Thiết bị: {device} | task={task} | model={model_name}")

    df = pd.read_csv(labels_csv)
    df["label"] = make_label_column(df, task)
    classes = sorted(df["label"].unique())
    c2i = {c: i for i, c in enumerate(classes)}
    train_tfm, eval_tfm = build_transforms(size)
    dl = lambda split, tfm, shuffle: DataLoader(
        FruitDataset(df[df.split == split], raw_dir, c2i, tfm), batch_size=tc["batch_size"],
        shuffle=shuffle, num_workers=tc["num_workers"], pin_memory=(device == "cuda"))
    train_dl, val_dl, test_dl = dl("train", train_tfm, True), dl("val", eval_tfm, False), dl("test", eval_tfm, False)
    print(f"Số lớp: {len(classes)} | train={len(train_dl.dataset)} val={len(val_dl.dataset)} test={len(test_dl.dataset)}")

    weight = None
    if tc["class_weights"]:
        counts = df[df.split == "train"]["label"].value_counts().reindex(classes).values
        weight = torch.tensor(counts.sum() / (len(classes) * counts), dtype=torch.float).to(device)
    criterion = nn.CrossEntropyLoss(weight=weight, label_smoothing=tc["label_smoothing"])

    model, head_params = build_model(model_name, len(classes))
    model.to(device)

    history, best_f1, bad_epochs = [], -1.0, 0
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
            tr_loss, tr_acc, tr_f1, _, _ = run_epoch(model, train_dl, device, criterion, opt)
            va_loss, va_acc, va_f1, _, _ = run_epoch(model, val_dl, device, criterion)
            sched.step()
            history.append(dict(epoch=epoch_no, phase=phase, train_loss=tr_loss, train_acc=tr_acc, train_f1=tr_f1,
                                val_loss=va_loss, val_acc=va_acc, val_f1=va_f1, sec=time.time() - t0))
            print(f"[{phase}] epoch {epoch_no:02d} | train loss {tr_loss:.3f} acc {tr_acc:.3f} | "
                  f"val loss {va_loss:.3f} acc {va_acc:.3f} F1 {va_f1:.3f} | {time.time() - t0:.0f}s")
            if va_f1 > best_f1:
                best_f1, bad_epochs = va_f1, 0
                torch.save({"model": model_name, "task": task, "classes": classes, "image_size": size,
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

    summary = dict(task=task, model=model_name, n_classes=len(classes), classes=classes,
                   params=sum(p.numel() for p in model.parameters()),
                   file_mb=round(os.path.getsize(out_dir / "best.pt") / 2**20, 2),
                   best_val_f1=best_f1, test_acc=te_acc, test_macro_f1=te_f1,
                   cpu_latency_ms=round(cpu_latency_ms(model, size), 1))
    json.dump(summary, open(out_dir / "summary.json", "w", encoding="utf-8"), indent=2, ensure_ascii=False)
    print(json.dumps(summary, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
