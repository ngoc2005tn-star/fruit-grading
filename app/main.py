"""FruitGrade AI – Hệ thống phân loại trái cây thông minh.

Chạy (từ thư mục gốc dự án):
    uvicorn app.main:app --reload
rồi mở http://127.0.0.1:8000
"""
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api_v1 import build_router
from app.pipeline import FruitGrader, load_config

STATIC = Path(__file__).parent / "static"
PAGES = ["", "dashboard", "analysis", "grading", "history", "reports", "models", "settings"]

cfg = load_config()
app = FastAPI(title="FruitGrade AI", docs_url="/api/docs", redoc_url=None)
app.mount("/static", StaticFiles(directory=STATIC), name="static")
grader = FruitGrader(cfg=cfg)          # nạp 2 mô hình một lần khi khởi động
app.include_router(build_router(grader, cfg))


def spa():
    return FileResponse(STATIC / "index.html")


for page in PAGES:                      # mọi trang dùng chung 1 file, trình duyệt tự điều hướng
    app.add_api_route("/" + page, spa, methods=["GET"], include_in_schema=False)
