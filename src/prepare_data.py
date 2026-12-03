"""Bước 1: Khảo sát, làm sạch, loại trùng và chia tập cho dữ liệu AFruitDB.

Chạy:  python src/prepare_data.py --config configs/config.yaml
Kết quả:
  data/processed/labels.csv          - danh sách ảnh + nhãn + tập (train/val/test)
  data/processed/stats_by_class.csv  - thống kê số ảnh theo loại × cấp
  data/processed/removed.csv         - ảnh bị loại (lỗi / trùng / không rõ nhãn) và lý do
"""
import argparse
import hashlib
import os
import random
import re
import sys
from pathlib import Path

import pandas as pd
import yaml
from PIL import Image

try:
    import imagehash  # pip install imagehash
except ImportError:
    imagehash = None

IMG_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}

# Từ khóa để đoán nhãn từ tên thư mục. Nếu bộ dữ liệu đặt tên khác, thêm từ khóa vào đây.
FRUIT_KEYWORDS = {
    "jujube": ["jujube", "tao_ta", "tao_tau"],
    "apple": ["apple"],
    "banana": ["banana", "chuoi"],
    "burmese_grape": ["burmese", "lotkon", "latkan"],
    "mango": ["mango", "xoai"],
    "papaya": ["papaya", "du_du", "dudu"],
    "tomato": ["tomato", "ca_chua"],
}
GRADE_PATTERNS = {
    "grade1": [r"\b1st\b", r"grade[\s_-]*1", r"\bgood\b", r"first"],
    "grade2": [r"\b2nd\b", r"grade[\s_-]*2", r"\bmedium\b", r"second"],
    "grade3": [r"\b3rd\b", r"grade[\s_-]*3", r"\bbad\b", r"third"],
}


def guess_fruit(path_str):
    s = path_str.lower().replace(" ", "_")
    for fruit, keys in FRUIT_KEYWORDS.items():
        if any(k in s for k in keys):
            return fruit
    return None


def guess_grade(path_str):
    # Chỉ xét các thư mục cha (không xét tên file) để tránh bắt nhầm số trong tên ảnh
    parts = [p.lower().replace("_", " ") for p in Path(path_str).parent.parts]
    for part in reversed(parts):
        for grade, pats in GRADE_PATTERNS.items():
            if any(re.search(p, part) for p in pats):
                return grade
    return None


def file_md5(path):
    h = hashlib.md5()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def stratified_split(df, ratios, seed):
    rng = random.Random(seed)
    df = df.copy()
    df["split"] = ""
    for _, idx in df.groupby(["fruit", "grade"]).groups.items():
        idx = list(idx)
        rng.shuffle(idx)
        n = len(idx)
        n_test = max(1, round(n * ratios["test"])) if n >= 3 else 0
        n_val = max(1, round(n * ratios["val"])) if n >= 3 else 0
        df.loc[idx[:n_test], "split"] = "test"
        df.loc[idx[n_test:n_test + n_val], "split"] = "val"
        df.loc[idx[n_test + n_val:], "split"] = "train"
    return df


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default="configs/config.yaml")
    ap.add_argument("--raw_dir", default=None, help="ghi đè data.raw_dir (vd trên Kaggle)")
    ap.add_argument("--out_dir", default=None, help="ghi đè data.processed_dir")
    args = ap.parse_args()

    cfg = yaml.safe_load(open(args.config, encoding="utf-8"))
    raw_dir = Path(args.raw_dir or cfg["data"]["raw_dir"])
    out_dir = Path(args.out_dir or cfg["data"]["processed_dir"])
    out_dir.mkdir(parents=True, exist_ok=True)
    thr = cfg["data"]["dedup_hash_threshold"]

    if not raw_dir.exists():
        sys.exit(f"Không tìm thấy thư mục dữ liệu: {raw_dir}")
    if imagehash is None:
        print("[!] Chưa cài imagehash -> chỉ loại ảnh trùng giống hệt (MD5). Nên: pip install imagehash")

    rows, removed = [], []
    keep = set(cfg["fruits"])
    files = sorted(p for p in raw_dir.rglob("*") if p.suffix.lower() in IMG_EXT)
    files = [p for p in files if guess_fruit(p.relative_to(raw_dir).as_posix()) in keep]
    print(f"Chỉ dùng các loại quả: {sorted(keep)}")
    print(f"Tìm thấy {len(files)} file ảnh trong {raw_dir}")

    for p in files:
        rel = p.relative_to(raw_dir).as_posix()
        fruit, grade = guess_fruit(rel), guess_grade(rel)
        if fruit is None or grade is None:
            removed.append({"path": rel, "reason": f"khong_ro_nhan(fruit={fruit},grade={grade})"})
            continue
        try:
            with Image.open(p) as im:
                im.verify()
            with Image.open(p) as im:
                im = im.convert("RGB")
                w, h = im.size
                phash = str(imagehash.phash(im)) if imagehash else None
        except Exception as e:
            removed.append({"path": rel, "reason": f"anh_loi:{type(e).__name__}"})
            continue
        rows.append({"path": rel, "fruit": fruit, "grade": grade, "width": w, "height": h,
                     "md5": file_md5(p), "phash": phash})

    df = pd.DataFrame(rows)
    if df.empty:
        sys.exit("Không có ảnh hợp lệ. Xem removed.csv để biết vì sao (thường do tên thư mục khác từ khóa).")

    # Loại trùng giống hệt
    dup_mask = df.duplicated("md5", keep="first")
    for r in df[dup_mask].itertuples():
        removed.append({"path": r.path, "reason": "trung_md5"})
    df = df[~dup_mask].reset_index(drop=True)

    # Loại gần trùng bằng perceptual hash (so trong cùng loại quả cho nhanh)
    if imagehash is not None:
        drop = set()
        for _, g in df.groupby("fruit"):
            hashes = [(i, imagehash.hex_to_hash(h)) for i, h in zip(g.index, g["phash"])]
            for a in range(len(hashes)):
                ia, ha = hashes[a]
                if ia in drop:
                    continue
                for b in range(a + 1, len(hashes)):
                    ib, hb = hashes[b]
                    if ib not in drop and (ha - hb) <= thr:
                        drop.add(ib)
                        removed.append({"path": df.at[ib, "path"],
                                        "reason": f"gan_trung_voi:{df.at[ia, 'path']}"})
        df = df.drop(index=list(drop)).reset_index(drop=True)

    df = stratified_split(df, cfg["data"]["split"], cfg["seed"])
    df["source"] = "afruitdb"
    df = df.drop(columns=["md5", "phash"])
    df.to_csv(out_dir / "labels.csv", index=False)
    pd.DataFrame(removed, columns=["path", "reason"]).to_csv(out_dir / "removed.csv", index=False)

    stats = df.pivot_table(index="fruit", columns="grade", values="path", aggfunc="count", fill_value=0)
    stats["total"] = stats.sum(axis=1)
    stats.loc["total"] = stats.sum()
    stats.to_csv(out_dir / "stats_by_class.csv")

    print("\n=== Số ảnh hợp lệ theo loại × cấp ===")
    print(stats)
    print("\n=== Số ảnh theo tập ===")
    print(df["split"].value_counts())
    print(f"\nĐã loại {len(removed)} ảnh (chi tiết trong removed.csv)")
    print(f"Kích thước ảnh phổ biến: {df.groupby(['width', 'height']).size().sort_values().tail(3).to_dict()}")
    print(f"Đã lưu: {out_dir / 'labels.csv'}")


if __name__ == "__main__":
    main()
