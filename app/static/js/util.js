// Tiện ích dùng chung: escape HTML, định dạng, tên hiển thị, lưu cấu hình, tải file.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const FRUITS = ["apple", "tomato", "mango", "banana"];
export const FRUIT_VI = { apple: "Táo", tomato: "Cà chua", mango: "Xoài", banana: "Chuối" };
export const FRUIT_EN = { apple: "Apple", tomato: "Tomato", mango: "Mango", banana: "Banana" };
export const ROUND = new Set(["apple", "tomato"]);
export const GRADES = ["A", "B", "C"];
export const GRADE_NAME = { A: "Cao cấp", B: "Tiêu chuẩn", C: "Giá trị thấp" };
export const GRADE_COLOR = { A: "var(--ga)", B: "var(--gb)", C: "var(--gc)", N: "var(--gn)" };
export const QUALITY_VI = { grade1: "Tốt (Grade 1)", grade2: "Trung bình (Grade 2)", grade3: "Kém (Grade 3)" };
export const SIZE_VI = { small: "Nhỏ", medium: "Vừa", large: "Lớn" };

const NF = new Intl.NumberFormat("vi-VN");
export const num = (x, d = 0) => (x == null || Number.isNaN(x) ? "—" : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: d, minimumFractionDigits: d }).format(x));
export const int = (x) => (x == null ? "—" : NF.format(Math.round(x)));
export const pct = (x, d = 0) => (x == null ? "—" : num(x * 100, d) + "%");
export const dt = (iso) => (iso ? new Date(iso).toLocaleString("vi-VN", { hour12: false }) : "—");
export const dateOnly = (iso) => (iso ? new Date(iso).toLocaleDateString("vi-VN") : "—");
export const bytes = (b) => (b < 1024 * 1024 ? num(b / 1024, 0) + " KB" : num(b / 1024 / 1024, 1) + " MB");

/** Định dạng độ dài theo đơn vị người dùng chọn (mm | cm); null -> "—" (không đổi thành 0). */
export function len(mm, unit = settings.get().unit) {
  if (mm == null) return null;
  return unit === "cm" ? num(mm / 10, 1) + " cm" : num(mm, 1) + " mm";
}

export function gradeBadge(g, size = "") {
  if (!g) return `<span class="badge g-N ${size}"><span class="sq">?</span>Chưa đủ dữ liệu</span>`;
  return `<span class="badge g-${g} ${size}"><span class="sq">${g}</span>Loại ${g} · ${GRADE_NAME[g]}</span>`;
}

// ---------------------------------------------------------------- vật chuẩn đo kích thước
export const REF_OPTIONS = [
  ["card", "Thẻ ngân hàng (85,6 × 53,98 mm)"],
  ["aruco", "ArUco marker (in sẵn)"],
  ["none", "Không dùng – không đo kích thước"],
];
export function refPayload(s) {
  return s.referenceType === "aruco" ? { reference_type: "aruco", marker_size_mm: s.markerSizeMm }
       : s.referenceType === "none" ? { reference_type: "none" } : { reference_type: "card" };
}
export function refLabel(m) {
  if (!m) return "vật chuẩn";
  if (m.label) return m.label;
  return m.type === "card" || Array.isArray(m.size_mm) ? "Thẻ chuẩn 85,6 × 53,98 mm" : `Marker ${m.size_mm ?? "?"} mm`;
}

// ---------------------------------------------------------------- cấu hình người dùng (localStorage)
const KEY = "fruitgrade.settings.v1";
const DEFAULTS = {
  theme: "light", sidebarCollapsed: false, unit: "mm", apiBase: "", forceDemo: false,
  referenceType: "card", markerSizeMm: 50, minConfidence: 0.6, thresholdsMm: null, maxUploadMb: 10,
};
function safeLS(fn, fallback) { try { return fn(); } catch { return fallback; } }
export const settings = {
  get() {
    const raw = safeLS(() => JSON.parse(localStorage.getItem(KEY) || "{}"), {}) || {};
    const s = { ...DEFAULTS, ...raw };
    if (!("referenceType" in raw) && raw.useMarker === false) s.referenceType = "none";   // cấu hình bản cũ
    delete s.useMarker;
    return s;
  },
  set(patch) {
    const next = { ...this.get(), ...patch };
    const ok = safeLS(() => (localStorage.setItem(KEY, JSON.stringify(next)), true), false);
    window.dispatchEvent(new CustomEvent("settings", { detail: next }));
    return ok;
  },
  reset() { safeLS(() => localStorage.removeItem(KEY)); window.dispatchEvent(new CustomEvent("settings", { detail: this.get() })); },
  defaults: DEFAULTS,
};

// ---------------------------------------------------------------- tải xuống
export function download(name, content, type = "text/plain;charset=utf-8") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
/** CSV có BOM UTF-8 để Excel đọc đúng tiếng Việt. */
export function csv(rows, headers) {
  const q = (v) => { const s = v == null ? "" : String(v); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return "﻿" + [headers.map((h) => q(h.label)).join(","), ...rows.map((r) => headers.map((h) => q(h.get(r))).join(","))].join("\r\n");
}

export const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
