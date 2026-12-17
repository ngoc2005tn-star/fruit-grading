// Component giao diện dùng chung: StatCard, EmptyState, ErrorState, LoadingState, Modal, Drawer, Toast.
import { icon } from "../icons.js";
import { esc } from "../util.js";

export function statCard({ label, value, hint = "", ic = "chart", tone = "" }) {
  // tone: "ga" | "gb" | "gc" | "info" | "" (mặc định xanh lá chủ đạo)
  return `<div class="card stat"><div class="ic" ${tone ? `style="background:var(--${tone}-soft);color:var(--${tone})"` : ""}>${icon(ic)}</div>
    <div style="min-width:0"><div class="lbl">${esc(label)}</div><div class="val num">${value}</div>${hint ? `<div class="hint">${hint}</div>` : ""}</div></div>`;
}
export const emptyState = ({ title, text = "", ic = "image", action = "" }) =>
  `<div class="state"><div class="art">${icon(ic, "lg")}</div><h3>${esc(title)}</h3>${text ? `<p>${text}</p>` : ""}${action}</div>`;
export const errorState = ({ title = "Đã xảy ra lỗi", text = "", action = "" }) =>
  `<div class="state err" role="alert"><div class="art">${icon("alert", "lg")}</div><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ""}${action}</div>`;
export const loadingState = (text = "Đang tải…") => `<div class="state" aria-live="polite"><div class="spin"></div><p>${esc(text)}</p></div>`;
export const alertBox = (kind, html, ic = kind === "err" ? "alert" : kind === "warn" ? "alert" : "info") =>
  `<div class="alert ${kind}" role="${kind === "err" ? "alert" : "status"}">${icon(ic, "sm")}<div>${html}</div></div>`;

// ---------------------------------------------------------------- toast
export function toast(msg, ic = "check") {
  let box = document.querySelector(".toasts");
  if (!box) { box = document.createElement("div"); box.className = "toasts"; box.setAttribute("aria-live", "polite"); document.body.appendChild(box); }
  const t = document.createElement("div"); t.className = "toast"; t.innerHTML = `${icon(ic, "sm")}<span>${esc(msg)}</span>`;
  box.appendChild(t); setTimeout(() => t.remove(), 3200);
}

// ---------------------------------------------------------------- modal xác nhận (trả về Promise<boolean>)
export function confirmModal({ title, text, ok = "Xác nhận", danger = false }) {
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const ov = document.createElement("div"); ov.className = "overlay";
    ov.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mdl-t"><h3 id="mdl-t">${esc(title)}</h3><p>${esc(text)}</p>
      <div class="acts"><button class="btn" data-a="no">Hủy</button><button class="btn ${danger ? "danger fill" : "pri"}" data-a="yes">${esc(ok)}</button></div></div>`;
    const close = (v) => { ov.remove(); document.removeEventListener("keydown", key); prev && prev.focus && prev.focus(); resolve(v); };
    const key = (e) => { if (e.key === "Escape") close(false); };
    ov.addEventListener("click", (e) => { if (e.target === ov) close(false); const a = e.target.closest("[data-a]"); if (a) close(a.dataset.a === "yes"); });
    document.addEventListener("keydown", key);
    document.body.appendChild(ov); ov.querySelector('[data-a="no"]').focus();
  });
}

// ---------------------------------------------------------------- drawer chi tiết
export function openDrawer({ title, body, onClose }) {
  const prev = document.activeElement;
  const ov = document.createElement("div"); ov.className = "overlay drawer-ov";
  ov.innerHTML = `<aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="drw-t">
    <div class="drawer-h"><h3 id="drw-t">${esc(title)}</h3><button class="btn ghost icon" data-close aria-label="Đóng">${icon("x")}</button></div>
    <div class="drawer-b"></div></aside>`;
  const b = ov.querySelector(".drawer-b");
  if (typeof body === "string") b.innerHTML = body; else b.appendChild(body);
  const close = () => { ov.remove(); document.removeEventListener("keydown", key); onClose && onClose(); prev && prev.focus && prev.focus(); };
  const key = (e) => { if (e.key === "Escape") close(); };
  ov.addEventListener("click", (e) => { if (e.target === ov || e.target.closest("[data-close]")) close(); });
  document.addEventListener("keydown", key);
  document.body.appendChild(ov); ov.querySelector("[data-close]").focus();
  return { el: b, close };
}
