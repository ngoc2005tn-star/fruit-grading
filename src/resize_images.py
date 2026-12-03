"""Bước 1b: Thu nhỏ ảnh trước khi đưa lên Kaggle.

Ảnh gốc 4000x3000 / 3000x3000 rất nặng, đọc chậm khi huấn luyện, và bị méo nếu ép thẳng về 224x224.
Script này: xoay đúng chiều theo EXIF -> đệm (pad) thành hình vuông bằng màu viền ảnh -> thu về SIZE x SIZE.
Ảnh lưu vào data/processed/images/ với cùng đường dẫn tương đối như trong labels.csv.

Chạy:  python src/resize_images.py --raw_dir data/raw/AFruitDB
"""
import argparse
from pathlib import Path

import numpy as np
import pandas as pd
from PIL import Image, ImageOps

ap = argparse.ArgumentParser()
ap.add_argument("--raw_dir", default="data/raw/AFruitDB")
ap.add_argument("--labels", default="data/processed/labels.csv")
ap.add_argument("--out_dir", default="data/processed/images")
ap.add_argument("--size", type=int, default=320)
args = ap.parse_args()

df = pd.read_csv(args.labels)
raw, out = Path(args.raw_dir), Path(args.out_dir)
new_paths = []
for i, rel in enumerate(df["path"]):
    im = ImageOps.exif_transpose(Image.open(raw / rel)).convert("RGB")
    w, h = im.size
    # Màu đệm = trung vị các điểm ảnh ở viền, để phần đệm trông giống nền gốc
    a = np.asarray(im)
    border = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    fill = tuple(int(v) for v in np.median(border, axis=0))
    side = max(w, h)
    canvas = Image.new("RGB", (side, side), fill)
    canvas.paste(im, ((side - w) // 2, (side - h) // 2))
    canvas = canvas.resize((args.size, args.size), Image.LANCZOS)
    new_rel = str(Path(rel).with_suffix(".jpg").as_posix())
    dst = out / new_rel
    dst.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(dst, quality=95)
    new_paths.append(new_rel)
    if (i + 1) % 200 == 0:
        print(f"{i + 1}/{len(df)}")

df["path"] = new_paths
df.to_csv(out / "labels.csv", index=False)
total_mb = sum(p.stat().st_size for p in out.rglob("*.jpg")) / 2**20
print(f"Xong {len(df)} ảnh -> {out} ({total_mb:.0f} MB). labels.csv mới: {out / 'labels.csv'}")
