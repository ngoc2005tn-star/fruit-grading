"""Vẽ hình thống kê dữ liệu cho báo cáo (Chương 2).

Chạy:  python src/eda_figures.py
Kết quả trong reports/figures/:
  class_distribution.png  - biểu đồ cột số ảnh theo loại quả × cấp chất lượng
  split_distribution.png  - số ảnh mỗi lớp trong train/val/test
  sample_grid.png         - lưới ảnh mẫu: mỗi hàng 1 loại quả, mỗi cột 1 cấp
"""
import argparse
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument("--labels", default="data/processed/images/labels.csv")
ap.add_argument("--img_dir", default="data/processed/images")
ap.add_argument("--out", default="reports/figures")
ap.add_argument("--per_cell", type=int, default=2, help="số ảnh mẫu mỗi ô loại×cấp")
args = ap.parse_args()

out = Path(args.out)
out.mkdir(parents=True, exist_ok=True)
df = pd.read_csv(args.labels)
fruits, grades = sorted(df.fruit.unique()), sorted(df.grade.unique())
fruit_vi = {"apple": "Táo", "banana": "Chuối", "mango": "Xoài", "tomato": "Cà chua"}
grade_vi = {"grade1": "Grade 1", "grade2": "Grade 2", "grade3": "Grade 3"}
colors = ["#2E7D32", "#F9A825", "#C62828"]

# 1. Phân bố theo loại × cấp
tab = df.pivot_table(index="fruit", columns="grade", values="path", aggfunc="count", fill_value=0)
ax = tab.rename(index=fruit_vi, columns=grade_vi).plot(kind="bar", color=colors, figsize=(8, 4.5), rot=0, width=0.75)
for c in ax.containers:
    ax.bar_label(c, fontsize=8)
ax.set_xlabel(""); ax.set_ylabel("Số ảnh"); ax.set_title("Phân bố ảnh theo loại quả và cấp chất lượng")
ax.legend(title="", ncol=3, loc="upper center", bbox_to_anchor=(0.5, -0.08), frameon=False); ax.spines[["top", "right"]].set_visible(False)
plt.tight_layout(); plt.savefig(out / "class_distribution.png", dpi=200); plt.close()

# 2. Phân bố theo tập
sp = df.pivot_table(index="fruit", columns="split", values="path", aggfunc="count", fill_value=0)[["train", "val", "test"]]
ax = sp.rename(index=fruit_vi).plot(kind="bar", stacked=True, color=["#1565C0", "#64B5F6", "#BBDEFB"], figsize=(7, 4.5), rot=0)
ax.set_xlabel(""); ax.set_ylabel("Số ảnh"); ax.set_title("Chia tập huấn luyện / kiểm định / kiểm thử (70/15/15)")
ax.spines[["top", "right"]].set_visible(False)
plt.tight_layout(); plt.savefig(out / "split_distribution.png", dpi=200); plt.close()

# 3. Lưới ảnh mẫu
n = args.per_cell
fig, axes = plt.subplots(len(fruits), len(grades) * n, figsize=(2 * len(grades) * n, 2.1 * len(fruits)))
for i, f in enumerate(fruits):
    for j, g in enumerate(grades):
        sub = df[(df.fruit == f) & (df.grade == g)].sample(min(n, ((df.fruit == f) & (df.grade == g)).sum()), random_state=1)
        for k in range(n):
            a = axes[i, j * n + k]
            a.axis("off")
            if k < len(sub):
                a.imshow(Image.open(Path(args.img_dir) / sub.path.iloc[k]))
            if i == 0 and k == 0:
                a.set_title(grade_vi[g], fontsize=11, loc="left")
    axes[i, 0].text(-0.15, 0.5, fruit_vi.get(f, f), transform=axes[i, 0].transAxes, rotation=90,
                    va="center", ha="right", fontsize=11)
plt.tight_layout(); plt.savefig(out / "sample_grid.png", dpi=150); plt.close()

print(f"Đã lưu hình vào {out.resolve()}")
