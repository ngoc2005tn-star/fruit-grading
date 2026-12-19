"""Đo thời gian xử lý của web FruitGrade AI (tiêu chí đề cương: <= 2 giây/ảnh trên máy không GPU).

Gửi ảnh thật qua API /api/v1/analyze giống hệt khi người dùng bấm "Phân tích" trên web,
đo thời gian từ lúc gửi đến lúc nhận kết quả (end-to-end), kèm thời gian xử lý phía server.

Cách chạy (2 cửa sổ terminal):
  1) uvicorn app.main:app --port 8000
  2) python src/bench_web.py --dir ..\\Fruit_Dataset_Anh_That --n 50

Kết quả: reports/latency/latency_<ngày giờ>.csv và summary_<ngày giờ>.txt
Chỉ dùng thư viện chuẩn của Python (không cần cài thêm).
"""
import argparse
import csv
import json
import os
import platform
import random
import statistics
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime
from pathlib import Path

IMG_EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def multipart(fields, file_field, filename, data):
    b = uuid.uuid4().hex
    out = []
    for k, v in fields.items():
        out += [f"--{b}", f'Content-Disposition: form-data; name="{k}"', "", str(v)]
    head = "\r\n".join(out + [f"--{b}", f'Content-Disposition: form-data; name="{file_field}"; filename="{filename}"',
                              "Content-Type: image/jpeg", "", ""]).encode()
    body = head + data + f"\r\n--{b}--\r\n".encode()
    return body, f"multipart/form-data; boundary={b}"


def post(url, path, ref):
    data = path.read_bytes()
    body, ctype = multipart({"reference_type": ref}, "image", path.name, data)
    req = urllib.request.Request(url, data=body, headers={"Content-Type": ctype}, method="POST")
    t = time.perf_counter()
    with urllib.request.urlopen(req, timeout=60) as r:
        res = json.loads(r.read())
    return (time.perf_counter() - t) * 1000, res, len(data)


def cpu_name():
    if platform.system() == "Windows":
        try:
            import winreg
            k = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0")
            return winreg.QueryValueEx(k, "ProcessorNameString")[0].strip()
        except Exception:
            pass
    return platform.processor() or platform.machine()


def pct(xs, q):
    xs = sorted(xs)
    i = min(len(xs) - 1, max(0, round(q / 100 * (len(xs) - 1))))
    return xs[i]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", required=True, help="thư mục ảnh thật (tìm cả thư mục con)")
    ap.add_argument("--n", type=int, default=50, help="số ảnh đo (chọn ngẫu nhiên)")
    ap.add_argument("--url", default="http://127.0.0.1:8000")
    ap.add_argument("--reference", default="card", choices=["card", "aruco", "none"],
                    help="vật chuẩn gửi kèm (card = đầy đủ các bước, kể cả tìm thẻ)")
    ap.add_argument("--warmup", type=int, default=3, help="số ảnh chạy làm nóng, không tính")
    ap.add_argument("--seed", type=int, default=42)
    a = ap.parse_args()

    files = sorted(p for p in Path(a.dir).rglob("*") if p.suffix.lower() in IMG_EXT)
    if not files:
        raise SystemExit(f"Không thấy ảnh trong {a.dir}")
    random.seed(a.seed)
    pick = random.sample(files, min(a.n + a.warmup, len(files)))
    url = a.url.rstrip("/") + "/api/v1/analyze"
    try:
        urllib.request.urlopen(a.url.rstrip("/") + "/api/v1/health", timeout=5).read()
    except Exception:
        raise SystemExit(f"Không kết nối được {a.url}. Hãy chạy trước: uvicorn app.main:app --port 8000")

    print(f"Làm nóng {a.warmup} ảnh...")
    for p in pick[:a.warmup]:
        post(url, p, a.reference)

    rows = []
    for i, p in enumerate(pick[a.warmup:], 1):
        try:
            ms, res, nbytes = post(url, p, a.reference)
        except urllib.error.HTTPError as e:
            print(f"  [{i}] {p.name}: lỗi HTTP {e.code} - bỏ qua")
            continue
        o = (res.get("objects") or [{}])[0]
        rows.append({"image": p.name, "bytes": nbytes, "width": res.get("image_width"), "height": res.get("image_height"),
                     "total_ms": round(ms, 1), "server_ms": res.get("inference_ms"),
                     **{f"t_{k}": v for k, v in (res.get("timings_ms") or {}).items()},
                     "fruit": o.get("fruit_type"), "quality": (o.get("quality") or {}).get("grade"),
                     "card_found": (res.get("marker") or {}).get("detected")})
        print(f"  [{i:3d}/{a.n}] {ms:7.0f} ms  {res.get('image_width')}x{res.get('image_height')}  {p.name}")

    if not rows:
        raise SystemExit("Không đo được ảnh nào.")
    tot = [r["total_ms"] for r in rows]
    srv = [r["server_ms"] for r in rows if r["server_ms"] is not None]
    over = sum(t > 2000 for t in tot)
    stamp = datetime.now().strftime("%Y%m%d_%H%M")
    out = Path("reports/latency")
    out.mkdir(parents=True, exist_ok=True)
    with open(out / f"latency_{stamp}.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)

    mp = statistics.median([r["width"] * r["height"] / 1e6 for r in rows if r["width"]])
    lines = [
        "ĐO THỜI GIAN XỬ LÝ – FruitGrade AI",
        f"Thời điểm     : {datetime.now():%d/%m/%Y %H:%M}",
        f"Máy           : {cpu_name()} | {os.cpu_count()} luồng | {platform.system()} {platform.release()} | không dùng GPU",
        f"Ảnh           : {len(rows)} ảnh từ {a.dir} (trung vị {mp:.1f} MP), vật chuẩn = {a.reference}",
        f"Toàn trình    : TB {statistics.mean(tot):.0f} ms | trung vị {statistics.median(tot):.0f} ms | "
        f"p95 {pct(tot, 95):.0f} ms | lớn nhất {max(tot):.0f} ms",
        (f"Phía server   : TB {statistics.mean(srv):.0f} ms | trung vị {statistics.median(srv):.0f} ms | p95 {pct(srv, 95):.0f} ms"
         if srv else "Phía server   : (không có)"),
        f"Vượt 2 giây   : {over}/{len(rows)} ảnh",
        "Từng bước (TB): " + (" | ".join(f"{k[2:]} {statistics.mean(r[k] for r in rows if k in r):.0f} ms"
                                         for k in rows[0] if k.startswith("t_")) or "(server bản cũ, không có)"),
        f"Kết luận      : {'ĐẠT' if pct(tot, 95) <= 2000 else 'CHƯA ĐẠT'} tiêu chí ≤ 2 giây/ảnh (xét theo p95)",
    ]
    txt = "\n".join(lines)
    (out / f"summary_{stamp}.txt").write_text(txt, encoding="utf-8")
    print("\n" + txt + f"\n\nĐã lưu: {out / f'latency_{stamp}.csv'} và summary_{stamp}.txt")


if __name__ == "__main__":
    main()
