// ImagePreview + DetectionOverlay: hiển thị ảnh giữ đúng tỉ lệ, lớp phủ AI vẽ theo tọa độ pixel ảnh gốc
// (bounding box, mask phân đoạn, marker) – chỉ vẽ những gì có dữ liệu. Có phóng to/thu nhỏ, kéo, toàn màn hình.
import { icon } from "../icons.js";
import { esc, FRUIT_VI, refLabel } from "../util.js";

const GCOL = { A: "#15803D", B: "#CA8A04", C: "#DC2626" };

export function createViewer(host, { labels = "" } = {}) {
  host.innerHTML = `<div class="viewer">
    <div class="vlabel">${labels}</div>
    <div class="tools" role="toolbar" aria-label="Công cụ xem ảnh">
      <button class="btn" data-t="overlay" aria-pressed="true" title="Bật/tắt lớp phủ AI" aria-label="Bật/tắt lớp phủ AI">${icon("layers", "sm")}</button>
      <button class="btn" data-t="in" title="Phóng to" aria-label="Phóng to">${icon("zoomIn", "sm")}</button>
      <button class="btn" data-t="out" title="Thu nhỏ" aria-label="Thu nhỏ">${icon("zoomOut", "sm")}</button>
      <button class="btn" data-t="fit" title="Vừa khung" aria-label="Vừa khung">${icon("refresh", "sm")}</button>
      <button class="btn" data-t="full" title="Toàn màn hình" aria-label="Toàn màn hình">${icon("maximize", "sm")}</button>
    </div>
    <div class="vp"><div class="stagebox"><img alt=""><svg aria-hidden="true"></svg></div></div></div>`;
  const root = host.firstElementChild, vp = root.querySelector(".vp"), box = root.querySelector(".stagebox");
  const img = box.querySelector("img"), svg = box.querySelector("svg");
  let W = 1, H = 1, scale = 1, base = 1, tx = 0, ty = 0, showOverlay = true, result = null, selected = 0;

  const apply = () => { box.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`; };
  function fit() {
    const vw = vp.clientWidth, vh = vp.clientHeight; base = Math.min(vw / W, vh / H);
    box.style.width = W + "px"; box.style.height = H + "px";
    scale = base; tx = (vw - W * scale) / 2; ty = (vh - H * scale) / 2; apply(); drawOverlay();
  }
  function zoom(f, cx = vp.clientWidth / 2, cy = vp.clientHeight / 2) {
    const ns = Math.min(base * 8, Math.max(base * 0.5, scale * f));
    tx = cx - (cx - tx) * (ns / scale); ty = cy - (cy - ty) * (ns / scale); scale = ns; apply(); drawOverlay();
  }
  function drawOverlay() {
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    if (!showOverlay || !result) { svg.innerHTML = ""; return; }
    const sw = 2.5 / scale, fs = 13 / scale;     // nét/chữ giữ cỡ hiển thị khi phóng to
    let s = "";
    const m = result.marker;
    if (m && m.corners) {
      s += `<polygon points="${m.corners.map((p) => p.join(",")).join(" ")}" fill="rgba(37,99,235,.12)" stroke="#2563EB" stroke-width="${sw}"/>`;
      m.corners.forEach(([x, y]) => (s += `<circle cx="${x}" cy="${y}" r="${4 / scale}" fill="#2563EB"/>`));
      // nhãn đặt ở góc cao nhất (trái nhất) để không đè lên quả
      const [x0, y0] = m.corners.reduce((b, p) => (p[1] < b[1] - 1 || (Math.abs(p[1] - b[1]) <= 1 && p[0] < b[0]) ? p : b));
      s += label(x0, y0 - 4 / scale, refLabel(m), "#2563EB", fs);
    }
    (result.objects || []).forEach((o, i) => {
      const col = GCOL[o.grade] || "#64748B", dim = result.objects.length > 1 && i !== selected;
      if (o.segmentation_polygon && o.segmentation_polygon.length > 2)
        s += `<polygon points="${o.segmentation_polygon.map((p) => p.join(",")).join(" ")}" fill="${col}" fill-opacity="${dim ? 0.08 : 0.2}" stroke="${col}" stroke-width="${sw * 0.8}" stroke-dasharray="${6 / scale} ${4 / scale}"/>`;
      if (o.bbox) {
        const [a, b, c, d] = o.bbox;
        s += `<rect x="${a}" y="${b}" width="${c - a}" height="${d - b}" fill="none" stroke="${col}" stroke-width="${sw}" opacity="${dim ? 0.5 : 1}"/>`;
        const conf = o.confidence != null ? ` ${Math.round(o.confidence * 100)}%` : "";
        s += label(a, b - 4 / scale, `${result.objects.length > 1 ? `#${i + 1} ` : ""}${FRUIT_VI[o.fruit_type] || o.fruit_type}${conf}${o.grade ? " · " + o.grade : ""}`, col, fs);
      }
    });
    svg.innerHTML = s;
  }
  function label(x, y, text, col, fs) {
    const w = text.length * fs * 0.58 + fs, h = fs * 1.6, yy = Math.max(h, y);
    return `<rect x="${x}" y="${yy - h}" width="${w}" height="${h}" rx="${fs * 0.35}" fill="${col}"/><text x="${x + fs * 0.5}" y="${yy - h * 0.3}" fill="#fff" font-size="${fs}" font-weight="600" font-family="Be Vietnam Pro, Segoe UI, sans-serif">${esc(text)}</text>`;
  }

  // tương tác: nút, con lăn, kéo
  root.querySelector(".tools").addEventListener("click", (e) => {
    const b = e.target.closest("[data-t]"); if (!b) return;
    const t = b.dataset.t;
    if (t === "in") zoom(1.3); else if (t === "out") zoom(1 / 1.3); else if (t === "fit") fit();
    else if (t === "overlay") { showOverlay = !showOverlay; b.setAttribute("aria-pressed", showOverlay); drawOverlay(); }
    else if (t === "full") { if (document.fullscreenElement) document.exitFullscreen(); else root.requestFullscreen?.().catch(() => {}); }
  });
  vp.addEventListener("wheel", (e) => { if (!img.src) return; e.preventDefault(); const r = vp.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  let drag = null;
  vp.addEventListener("pointerdown", (e) => { drag = { x: e.clientX - tx, y: e.clientY - ty }; vp.setPointerCapture(e.pointerId); vp.classList.add("dragging"); });
  vp.addEventListener("pointermove", (e) => { if (!drag) return; tx = e.clientX - drag.x; ty = e.clientY - drag.y; apply(); });
  const end = () => { drag = null; vp.classList.remove("dragging"); };
  vp.addEventListener("pointerup", end); vp.addEventListener("pointercancel", end);
  const ro = new ResizeObserver(() => fit()); ro.observe(vp);
  document.addEventListener("fullscreenchange", () => setTimeout(fit, 50));

  return {
    root,
    /** Hiển thị ảnh; w,h = kích thước ảnh gốc mà tọa độ lớp phủ tham chiếu (mặc định = kích thước ảnh). */
    async setImage(src, w, h) {
      img.src = src; await img.decode().catch(() => {});
      W = w || img.naturalWidth || 1; H = h || img.naturalHeight || 1; fit();
    },
    setResult(r, sel = 0) { result = r; selected = sel; drawOverlay(); },
    setLabels(html) { root.querySelector(".vlabel").innerHTML = html; },
    destroy() { ro.disconnect(); },
  };
}
