"""Tách vùng quả cho ảnh huấn luyện, dùng cho tăng cường dữ liệu "thay nền" (train.py --aug E).

  python src/make_masks.py --root data/processed/images --out data/processed/masks

Mỗi ảnh có mặt nạ đáng tin được lưu thành <out>/<path>.png; ảnh tách không chắc bị bỏ qua
(khi huấn luyện vẫn dùng ảnh gốc).
"""
import argparse
import os
from multiprocessing import Pool
from pathlib import Path

import cv2
import numpy as np
import pandas as pd

from size_estimation import segment_fruit

NO_MARKER = np.array([[0, 0], [2, 0], [2, 2], [0, 2]], np.float32)


def good_mask(mask, cnt):
    """Mặt nạ hợp lệ: diện tích vừa phải, không chạm viền ảnh nhiều, hình dạng liền khối."""
    if mask is None or cnt is None:
        return False
    m = mask > 0
    edge = np.concatenate([m[0], m[-1], m[:, 0], m[:, -1]]).mean()
    solid = cv2.contourArea(cnt) / max(1.0, cv2.contourArea(cv2.convexHull(cnt)))
    return 0.02 <= m.mean() <= 0.7 and edge < 0.03 and solid > 0.8


def process(job):
    src, dst = job
    img = cv2.imdecode(np.fromfile(src, np.uint8), cv2.IMREAD_COLOR)
    mask, cnt = segment_fruit(img, NO_MARKER, margin=0.06)
    if not good_mask(mask, cnt):
        return False
    dst.parent.mkdir(parents=True, exist_ok=True)
    cv2.imencode(".png", mask)[1].tofile(dst)
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default="data/processed/images")
    ap.add_argument("--labels", default="data/processed/images/labels.csv")
    ap.add_argument("--out", default="data/processed/masks")
    ap.add_argument("--workers", type=int, default=max(1, (os.cpu_count() or 2) - 2))
    a = ap.parse_args()
    df = pd.read_csv(a.labels)
    jobs = [(Path(a.root) / p, (Path(a.out) / p).with_suffix(".png")) for p in df["path"]]
    with Pool(a.workers, initializer=cv2.setNumThreads, initargs=(1,)) as pool:
        ok = pool.map(process, jobs, chunksize=8)
    print(df.assign(mask=ok).groupby(["fruit", "split"])["mask"].agg(["sum", "count"]))


if __name__ == "__main__":
    main()
