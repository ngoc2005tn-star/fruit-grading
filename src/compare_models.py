"""Gom summary.json của mọi lần huấn luyện thành bảng so sánh (dùng cho Chương 3).

Chạy:  python src/compare_models.py --out outputs
Kết quả:
  outputs/model_comparison.csv  - mỗi lần chạy một dòng
  outputs/ablation_summary.csv  - gộp các lần chạy cùng cấu hình (khác seed): trung bình ± độ lệch chuẩn
"""
import argparse
import json
from pathlib import Path

import pandas as pd

ap = argparse.ArgumentParser()
ap.add_argument("--out", default="outputs")
args = ap.parse_args()

rows = []
for p in Path(args.out).glob("*/summary.json"):
    r = json.load(open(p, encoding="utf-8"))
    r["run"] = p.parent.name
    rows.append(r)
if not rows:
    raise SystemExit(f"Chưa có summary.json nào trong {args.out}")

df = pd.DataFrame(rows)
# Các lần chạy vòng 1 chưa có những cột này -> điền giá trị mặc định lúc đó
defaults = dict(aug="A", image_size=224, seed=42, lr_finetune=0.0001,
                test_acc_tta=float("nan"), test_macro_f1_tta=float("nan"))
for k, v in defaults.items():
    if k not in df:
        df[k] = v
    df[k] = df[k].fillna(v) if k not in ("test_acc_tta", "test_macro_f1_tta") else df[k]

cols = ["run", "task", "model", "aug", "image_size", "lr_finetune", "seed", "params", "file_mb",
        "test_acc", "test_macro_f1", "test_macro_f1_tta", "cpu_latency_ms"]
out = df[cols].copy()
out["params"] = (out["params"] / 1e6).round(2).astype(str) + "M"
for c in ["test_acc", "test_macro_f1", "test_macro_f1_tta"]:
    out[c] = out[c].round(4)
out = out.sort_values(["task", "model", "aug", "image_size", "seed"])
out.to_csv(Path(args.out) / "model_comparison.csv", index=False)
print("=== Từng lần chạy ===")
print(out.drop(columns=["run"]).to_string(index=False))

g = df.groupby(["task", "model", "aug", "image_size", "lr_finetune"])
summ = g.agg(n_seeds=("seed", "nunique"),
             f1_mean=("test_macro_f1", "mean"), f1_std=("test_macro_f1", "std"),
             f1_tta_mean=("test_macro_f1_tta", "mean"), f1_tta_std=("test_macro_f1_tta", "std"),
             acc_mean=("test_acc", "mean")).reset_index()
summ = summ.round(4).sort_values(["task", "f1_mean"], ascending=[True, False])
summ.to_csv(Path(args.out) / "ablation_summary.csv", index=False)
print("\n=== Gộp theo cấu hình (trung bình qua các seed) ===")
print(summ.to_string(index=False))
