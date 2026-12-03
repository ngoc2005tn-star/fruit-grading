# Hệ thống phân loại trái cây và phân cấp giá trị thương mại

Đồ án tốt nghiệp – Hoàng Bảo Ngọc (KHMT K22A) – GVHD: TS. Nguyễn Đức Bình

## Cấu trúc thư mục

```
fruit-grading/
├── configs/config.yaml        # mọi tham số: seed, chia tập, siêu tham số
├── src/
│   ├── prepare_data.py        # làm sạch, loại trùng, chia train/val/test
│   ├── train.py               # huấn luyện + đánh giá 1 mô hình
│   └── compare_models.py      # gom kết quả thành bảng so sánh
├── notebooks/
│   └── kaggle_train.ipynb     # notebook chạy trên Kaggle
├── data/                      # (không đưa lên Git)
│   ├── raw/AFruitDB/
│   └── processed/
├── outputs/                   # (không đưa lên Git) kết quả tải về từ Kaggle
├── models/                    # trọng số dùng cho ứng dụng web
├── app/                       # ứng dụng web (Tuần 8)
└── requirements.txt
```

## Cài đặt trên máy (VS Code)

```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate
pip install -r requirements.txt
```

## Chạy

```bash
# 1. Chuẩn bị dữ liệu
python src/prepare_data.py --raw_dir data/raw/AFruitDB

# 2. Huấn luyện (nên chạy trên Kaggle, xem notebooks/kaggle_train.ipynb)
python src/train.py --task fruit --model mobilenet_v3_large

# 3. Bảng so sánh mô hình
python src/compare_models.py --out outputs
```

Tham số `--task`: `fruit` (loại quả), `grade` (3 cấp chất lượng), `joint` (18 lớp loại×cấp).
Tham số `--model`: `simple_cnn`, `mobilenet_v3_small`, `mobilenet_v3_large`, `efficientnet_b0`, `resnet50`.

## Dữ liệu

AFruitDB – Mendeley Data, DOI: 10.17632/bz65dz2pbj.1
