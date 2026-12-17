"""Đánh giá và hiệu chuẩn mô-đun ước lượng kích cỡ trên ảnh tự chụp.

Chuẩn bị file data/size/measurements.csv với các cột:
    image,fruit,true_mm
    tao_01_a.jpg,apple,72.5
    ...
  - image  : tên file ảnh trong data/size/images/
  - fruit  : apple | banana | mango | tomato
  - true_mm: số đo bằng thước kẹp (táo, cà chua: đường kính ngang lớn nhất;
             chuối, xoài: chiều dài)

Chạy:
  python src/eval_size.py                 # đánh giá với cấu hình hiện tại
  python src/eval_size.py --fit           # + chia 50/50 theo quả: học hệ số hiệu chỉnh trên một nửa,
                                          #   đánh giá trên nửa còn lại, và gợi ý ngưỡng Nhỏ/Vừa/Lớn
Kết quả trong reports/size/: predictions.csv, metrics.csv, scatter.png, debug/ (ảnh minh họa)
"""
import argparse
import json
from pathlib import Path

import cv2
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from size_estimation import classify, estimate_size, load_size_cfg

ap = argparse.ArgumentParser()
ap.add_argument("--csv", default="data/size/measurements.csv")
ap.add_argument("--img_dir", default="data/size/images")
ap.add_argument("--config", default="configs/config.yaml")
ap.add_argument("--out", default="reports/size")
ap.add_argument("--fit", action="store_true")
ap.add_argument("--seed", type=int, default=42)
ap.add_argument("--reference", default=None, choices=["card", "aruco", "auto"], help="vật chuẩn (mặc định theo config: card)")
args = ap.parse_args()

cfg = load_size_cfg(args.config)
if args.reference:
    cfg["reference"] = args.reference
cfg_raw = dict(cfg, correction={})          # đo thô, chưa hiệu chỉnh
out = Path(args.out); (out / "debug").mkdir(parents=True, exist_ok=True)
df = pd.read_csv(args.csv)

rows = []
for r in df.itertuples():
    img = cv2.imread(str(Path(args.img_dir) / r.image))
    if img is None:
        rows.append(dict(image=r.image, fruit=r.fruit, true_mm=r.true_mm, ok=False, msg="không đọc được ảnh"))
        continue
    res = estimate_size(img, r.fruit, cfg_raw, out / "debug" / r.image)
    rows.append(dict(image=r.image, fruit=r.fruit, true_mm=r.true_mm, ok=res.ok, msg=res.message,
                     raw_mm=res.measure_mm, tilt=res.tilt_ratio))
pred = pd.DataFrame(rows)
failed = pred[~pred.ok]
if len(failed):
    print(f"[!] {len(failed)} ảnh đo thất bại:\n{failed[['image', 'msg']].to_string(index=False)}")
pred = pred[pred.ok].copy()

# Ngưỡng: dùng ngưỡng trong config; với --fit thì gợi ý theo phân vị 33/67% của số đo thật
thresholds = dict(cfg["thresholds_mm"])
corr = {}
pred["set"] = "test"
if args.fit:
    rng = np.random.default_rng(args.seed)
    # Chia theo QUẢ (không theo ảnh) để mọi ảnh của 1 quả nằm cùng một phía
    pred["fruit_id"] = pred["image"].str.rsplit("_", n=1).str[0]
    for f, g in pred.groupby("fruit"):
        ids = g.fruit_id.unique(); rng.shuffle(ids)
        calib_ids = set(ids[: len(ids) // 2])
        pred.loc[g.index, "set"] = np.where(g.fruit_id.isin(calib_ids), "calib", "test")
        c = pred.loc[g.index][pred.loc[g.index, "set"] == "calib"]
        a, b = np.polyfit(c.raw_mm, c.true_mm, 1) if len(c) >= 3 else (1.0, 0.0)
        corr[f] = [round(float(a), 4), round(float(b), 2)]
        q1, q2 = np.percentile(g.true_mm, [33.3, 66.7])
        thresholds[f] = [round(float(q1), 1), round(float(q2), 1)]

pred["pred_mm"] = [corr.get(f, [1, 0])[0] * x + corr.get(f, [1, 0])[1] for f, x in zip(pred.fruit, pred.raw_mm)]
pred["err_mm"] = pred.pred_mm - pred.true_mm
pred["true_class"] = [classify(f, v, {"thresholds_mm": thresholds}) for f, v in zip(pred.fruit, pred.true_mm)]
pred["pred_class"] = [classify(f, v, {"thresholds_mm": thresholds}) for f, v in zip(pred.fruit, pred.pred_mm)]
pred.to_csv(out / "predictions.csv", index=False)

test = pred[pred.set == "test"]
def metrics(g):
    return pd.Series(dict(n=len(g), MAE_mm=g.err_mm.abs().mean(), bias_mm=g.err_mm.mean(),
                          MAPE_pct=(g.err_mm.abs() / g.true_mm).mean() * 100,
                          size_class_acc=(g.true_class == g.pred_class).mean()))
m = test.groupby("fruit").apply(metrics, include_groups=False)
m.loc["ALL"] = metrics(test)
m = m.round(3)
m.to_csv(out / "metrics.csv")
print("\n=== Sai số trên tập kiểm tra" + (" (nửa không dùng để hiệu chỉnh)" if args.fit else "") + " ===")
print(m.to_string())

fig, ax = plt.subplots(figsize=(5.5, 5.5))
for f, g in test.groupby("fruit"):
    ax.scatter(g.true_mm, g.pred_mm, label=f, s=18, alpha=0.8)
lo, hi = test[["true_mm", "pred_mm"]].min().min() - 5, test[["true_mm", "pred_mm"]].max().max() + 5
ax.plot([lo, hi], [lo, hi], "k--", lw=1)
ax.set_xlabel("Số đo thước kẹp (mm)"); ax.set_ylabel("Ước lượng từ ảnh (mm)")
ax.set_title("So sánh kích thước đo thật và ước lượng"); ax.legend()
plt.tight_layout(); plt.savefig(out / "scatter.png", dpi=200); plt.close()

if args.fit:
    print("\nDán vào configs/config.yaml (mục size):")
    print("  correction:", json.dumps(corr))
    print("  thresholds_mm:", json.dumps(thresholds))
print(f"\nĐã lưu kết quả vào {out.resolve()}")
