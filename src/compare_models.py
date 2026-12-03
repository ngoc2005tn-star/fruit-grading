"""Gom summary.json của mọi lần huấn luyện thành 1 bảng so sánh (dùng cho Chương 3).

Chạy:  python src/compare_models.py --out outputs
"""
import argparse
import json
from pathlib import Path

import pandas as pd

ap = argparse.ArgumentParser()
ap.add_argument("--out", default="outputs")
args = ap.parse_args()

rows = [json.load(open(p, encoding="utf-8")) for p in Path(args.out).glob("*/summary.json")]
if not rows:
    raise SystemExit(f"Chưa có summary.json nào trong {args.out}")
df = pd.DataFrame(rows)[["task", "model", "params", "file_mb", "test_acc", "test_macro_f1", "cpu_latency_ms"]]
df["params"] = (df["params"] / 1e6).round(2).astype(str) + "M"
df[["test_acc", "test_macro_f1"]] = df[["test_acc", "test_macro_f1"]].round(4)
df = df.sort_values(["task", "test_macro_f1"], ascending=[True, False])
print(df.to_string(index=False))
df.to_csv(Path(args.out) / "model_comparison.csv", index=False)
