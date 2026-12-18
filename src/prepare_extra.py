"""Bước 1c: Gộp dữ liệu bổ sung (FruitNet, Fruits Fresh and Rotten, Fruits-360) theo bảng quy đổi nhãn.

Bảng quy đổi (đã chốt):
  FruitNet        Good -> grade1 | Bad -> grade3 | Mixed -> LOẠI (ảnh chứa nhiều quả tốt + xấu,
                  không khớp giả định 1 quả / 1 ảnh của hệ thống)
  Fresh & Rotten  fresh -> grade1 | rotten -> grade3
  Fruits-360      không có nhãn chất lượng -> grade để trống, chỉ dùng cho bài toán loại quả
Chỉ giữ 4 loại quả trong config (apple, banana, mango, tomato). Không có nguồn nào sinh grade2.

Ảnh bổ sung CHỈ dùng để huấn luyện (split = train); tập val/test vẫn là của bộ chính,
nên kết quả so sánh được với các thí nghiệm trước.

Chạy (mỗi nguồn một lệnh, thư mục là nơi bạn giải nén):
  python src/prepare_extra.py --source fruitnet     --root data/extra_raw/FruitNet
  python src/prepare_extra.py --source fresh_rotten --root data/extra_raw/fresh_rotten
  python src/prepare_extra.py --source fruits360    --root data/extra_raw/fruits-360
Thêm --exclude_dir <thư mục ảnh kiểm thử ngoài> để chắc chắn không ảnh nào trùng với tập kiểm thử ngoài.

Kết quả:
  data/processed/images/extra/<source>/<fruit>_<grade>/*.jpg   (đệm vuông, 320 px - giống bộ chính)
  data/processed/images/labels_extra.csv                       (path, fruit, grade, split, source)
  reports/extra/<source>_summary.csv và <source>_removed.csv
"""
import argparse
import random
import shutil
import re
from pathlib import Path

import numpy as np
import pandas as pd
import yaml
from PIL import Image, ImageOps

IMG_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}

# Từ khóa nhận loại quả theo TỪ (không theo chuỗi con) để tránh bắt nhầm
# pineapple -> apple, mangostan -> mango.
FRUIT_WORDS = {
    "apple": {"apple", "apples", "freshapples", "rottenapples"},
    "banana": {"banana", "bananas", "freshbanana", "rottenbanana"},
    "mango": {"mango", "mangos", "mangoes"},
    "tomato": {"tomato", "tomatoes", "tomatos"},
}
NOT_FRUIT = {"pineapple", "mangostan", "mangosteen", "custard", "rose", "sugar", "star", "tree", "physalis"}

QUALITY_RULES = {   # nguồn -> [(regex trên đường dẫn thư mục, grade | "skip")]
    "fruitnet": [(r"mix", "skip"), (r"good", "grade1"), (r"bad", "grade3")],
    "fresh_rotten": [(r"rotten", "grade3"), (r"fresh", "grade1")],
    "fruits360": [],
}


def words(path):
    parts = [p.lower() for p in Path(path).parent.parts]
    return set(w for p in parts for w in re.split(r"[^a-z]+", p) if w)


def guess_fruit(path):
    ws = words(path)
    if ws & NOT_FRUIT:
        return None
    for fruit, keys in FRUIT_WORDS.items():
        if ws & keys:
            return fruit
    return None


def guess_quality(path, source):
    s = " ".join(p.lower() for p in Path(path).parent.parts)
    for pat, g in QUALITY_RULES[source]:
        if re.search(pat, s):
            return g
    return None


def dhash(im, size=8):
    """Hash sai khác (difference hash) 64 bit - không cần thư viện imagehash."""
    g = np.asarray(im.convert("L").resize((size + 1, size), Image.BILINEAR), dtype=np.int16)
    return np.packbits((g[:, 1:] > g[:, :-1]).flatten())


def hamming(a, b):
    return int(np.unpackbits(np.bitwise_xor(a, b)).sum())


def pad_square(im, size):
    """Giống resize_images.py: đệm vuông bằng màu viền rồi thu về size x size."""
    im = ImageOps.exif_transpose(im).convert("RGB")
    w, h = im.size
    a = np.asarray(im)
    border = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    fill = tuple(int(v) for v in np.median(border, axis=0))
    side = max(w, h)
    canvas = Image.new("RGB", (side, side), fill)
    canvas.paste(im, ((side - w) // 2, (side - h) // 2))
    return canvas.resize((size, size), Image.LANCZOS)


class HashIndex:
    """Tập hash đã thấy; near() kiểm tra có ảnh nào cách <= thr bit không."""
    def __init__(self, thr):
        self.thr, self.items = thr, []

    def near(self, h):
        return any(hamming(h, x) <= self.thr for x in self.items)

    def add(self, h):
        self.items.append(h)


def hashes_of_dir(root, limit=None):
    out = []
    files = [p for p in Path(root).rglob("*") if p.suffix.lower() in IMG_EXT]
    for p in files[:limit]:
        try:
            out.append(dhash(Image.open(p)))
        except Exception:
            pass
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True, choices=list(QUALITY_RULES))
    ap.add_argument("--root", required=True, help="thư mục đã giải nén của nguồn dữ liệu")
    ap.add_argument("--config", default="configs/config.yaml")
    ap.add_argument("--images_dir", default="data/processed/images", help="thư mục ảnh bộ chính (đã resize)")
    ap.add_argument("--max_per_class", type=int, default=None,
                    help="tối đa số ảnh mỗi nhóm loại×cấp (mặc định: fruits360 150, còn lại 400)")
    ap.add_argument("--size", type=int, default=320)
    ap.add_argument("--dedup", type=int, default=6, help="ngưỡng Hamming dhash coi là trùng (0-64)")
    ap.add_argument("--exclude_dir", action="append", default=[],
                    help="thư mục ảnh không được trùng (vd tập kiểm thử ngoài); dùng nhiều lần được")
    ap.add_argument("--seed", type=int, default=42)
    a = ap.parse_args()

    cfg = yaml.safe_load(open(a.config, encoding="utf-8"))
    keep = set(cfg["fruits"])
    cap = a.max_per_class or (150 if a.source == "fruits360" else 400)
    random.seed(a.seed)
    img_dir = Path(a.images_dir)
    out_root = img_dir / "extra" / a.source
    rep = Path("reports/extra")
    rep.mkdir(parents=True, exist_ok=True)

    # 1. Liệt kê và gán nhãn
    files = sorted(p for p in Path(a.root).rglob("*") if p.suffix.lower() in IMG_EXT)
    if not files:
        raise SystemExit(f"Không thấy ảnh nào trong {a.root}")
    groups, removed = {}, []
    for p in files:
        rel = p.relative_to(a.root).as_posix()
        if a.source == "fruits360" and re.search(r"(^|/)test", rel.lower()):
            removed.append((rel, "fruits360: bỏ thư mục Test để khỏi lấy 2 lần cùng một quả"))
            continue
        fruit = guess_fruit(rel)
        if fruit is None or fruit not in keep:
            continue          # loại quả khác (guava, lime, orange...) - không ghi vào removed cho gọn
        q = guess_quality(rel, a.source)
        if q == "skip":
            continue          # nhãn Mixed: bỏ qua, không ghi lại
        if a.source != "fruits360" and q is None:
            removed.append((rel, "không đoán được chất lượng từ tên thư mục"))
            continue
        groups.setdefault((fruit, q or ""), []).append(p)

    # 2. Hash ảnh cần tránh trùng: bộ chính (mọi split) + thư mục loại trừ + nguồn đã gộp trước
    print("Đang tính hash ảnh bộ chính và ảnh cần loại trừ...")
    idx = HashIndex(a.dedup)
    for p in img_dir.rglob("*.jpg"):
        if p.relative_to(img_dir).parts[0] == "extra":
            continue
        try:
            idx.add(dhash(Image.open(p)))
        except Exception:
            pass
    for d in a.exclude_dir:
        for h in hashes_of_dir(d):
            idx.add(h)
    n_ref = len(idx.items)

    # 3. Lấy mẫu ngẫu nhiên tối đa `cap` ảnh/nhóm, bỏ ảnh lỗi và gần trùng, rồi lưu
    old = img_dir / "labels_extra.csv"
    rows_old = pd.read_csv(old) if old.exists() else pd.DataFrame(columns=["path", "fruit", "grade", "split", "source"])
    rows_old = rows_old[rows_old.source != a.source]           # chạy lại thì ghi đè nguồn này
    for p in rows_old.path:
        try:
            idx.add(dhash(Image.open(img_dir / p)))
        except Exception:
            pass

    if out_root.exists():
        shutil.rmtree(out_root)        # chạy lại một nguồn: xóa ảnh cũ của nguồn đó
    rows, summary = [], []
    for (fruit, g), paths in sorted(groups.items()):
        random.shuffle(paths)
        kept = 0
        sub = out_root / f"{fruit}_{g or 'nograde'}"
        sub.mkdir(parents=True, exist_ok=True)
        for p in paths:
            if kept >= cap:
                break
            rel = p.relative_to(a.root).as_posix()
            try:
                im = Image.open(p)
                im.load()
            except Exception:
                removed.append((rel, "lỗi đọc ảnh"))
                continue
            if min(im.size) < 64:
                removed.append((rel, "ảnh quá nhỏ"))
                continue
            sq = pad_square(im, a.size)
            h = dhash(sq)
            if idx.near(h):
                removed.append((rel, "trùng/gần trùng ảnh đã có"))
                continue
            idx.add(h)
            name = f"{a.source}_{fruit}_{g or 'ng'}_{kept:04d}.jpg"
            sq.save(sub / name, quality=95)
            rows.append({"path": (sub / name).relative_to(img_dir).as_posix(), "fruit": fruit,
                         "grade": g, "split": "train", "source": a.source})
            kept += 1
        summary.append({"source": a.source, "fruit": fruit, "grade": g or "(không có)",
                        "found": len(paths), "kept": kept})
        print(f"  {fruit:7s} {g or '(không có)':10s} tìm thấy {len(paths):5d} -> giữ {kept}")

    df = pd.concat([rows_old, pd.DataFrame(rows)], ignore_index=True)
    df.to_csv(old, index=False)
    pd.DataFrame(summary).to_csv(rep / f"{a.source}_summary.csv", index=False)
    pd.DataFrame(removed, columns=["path", "reason"]).to_csv(rep / f"{a.source}_removed.csv", index=False)
    dup = sum(1 for _, r in removed if r.startswith("trùng"))
    print(f"Xong {a.source}: thêm {len(rows)} ảnh (đã so trùng với {n_ref} ảnh), "
          f"loại {dup} ảnh trùng. Tổng labels_extra.csv: {len(df)} dòng -> {old}")


if __name__ == "__main__":
    main()
