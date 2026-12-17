// Biểu đồ SVG nhẹ, tự co giãn theo khung (ResizeObserver), có tooltip, chú giải và nhãn số.
// Cấp A/B/C phân biệt bằng cả màu lẫn hoa văn (không chỉ dựa vào màu).
import { esc } from "../util.js";

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const PATTERNS = `<defs>
  <pattern id="pB" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--gb)"/><rect width="2" height="6" fill="rgba(255,255,255,.35)"/></pattern>
  <pattern id="pC" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="var(--gc)"/><rect width="6" height="2" fill="rgba(255,255,255,.35)"/></pattern>
</defs>`;
export const GRADE_FILL = { A: "var(--ga)", B: "url(#pB)", C: "url(#pC)" };

function mount(el, draw) {
  el.classList.add("chart");
  const tip = document.createElement("div"); tip.className = "chart-tip"; tip.hidden = true;
  const render = () => {
    const w = Math.max(260, Math.floor(el.clientWidth));
    el.innerHTML = ""; el.insertAdjacentHTML("beforeend", draw(w)); el.appendChild(tip);
    el.querySelectorAll("[data-tip]").forEach((n) => {
      n.addEventListener("mousemove", (e) => {
        const r = el.getBoundingClientRect(); tip.hidden = false; tip.innerHTML = n.dataset.tip;
        tip.style.left = e.clientX - r.left + "px"; tip.style.top = e.clientY - r.top - 6 + "px";
      });
      n.addEventListener("mouseleave", () => (tip.hidden = true));
    });
  };
  render();
  const ro = new ResizeObserver(() => { if (Math.abs(el.clientWidth - (el._w || 0)) > 4) { el._w = el.clientWidth; render(); } });
  el._w = el.clientWidth; ro.observe(el);
  return () => ro.disconnect();
}
const niceMax = (v, integer = true) => {
  if (integer) {                       // số đếm: chia 4 khoảng nguyên
    if (v <= 4) return 4;
    const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((s) => s * 4 >= v) || Math.ceil(v / 4);
    return step * 4;
  }
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v))); return Math.ceil(v / p * 2) / 2 * p;
};
const tick = (v, max) => (max >= 10 ? Math.round(v) : +v.toFixed(max >= 2 ? 1 : 2));

/** Cột nhóm. series: [{name, fill, values[]}] */
export function groupedBar(el, { categories, series, unit = "", height = 260, ariaLabel = "" }) {
  return mount(el, (W) => {
    const H = height, L = 40, R = 10, T = 18, B = 34, iw = W - L - R, ih = H - T - B;
    const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
    const gw = iw / categories.length, bw = Math.min(30, (gw * 0.72) / series.length);
    let s = `<svg ${NS} viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(ariaLabel)}">${PATTERNS}`;
    for (let i = 0; i <= 4; i++) {
      const y = T + ih - (ih * i) / 4, v = (max * i) / 4;
      s += `<line class="grid-l" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text x="${L - 6}" y="${y + 4}" text-anchor="end">${Math.round(v)}</text>`;
    }
    categories.forEach((c, ci) => {
      const x0 = L + ci * gw + (gw - bw * series.length) / 2;
      series.forEach((sr, si) => {
        const v = sr.values[ci] || 0, h = (v / max) * ih, x = x0 + si * bw, y = T + ih - h;
        s += `<rect x="${x + 1}" y="${y}" width="${bw - 2}" height="${Math.max(h, v ? 1 : 0)}" rx="3" fill="${sr.fill}" data-tip="<b>${esc(c)}</b> · ${esc(sr.name)}: ${v}${unit}"/>`;
        if (v) s += `<text class="val" x="${x + bw / 2}" y="${y - 4}" text-anchor="middle">${v}</text>`;
      });
      s += `<text x="${L + ci * gw + gw / 2}" y="${H - 12}" text-anchor="middle" style="font-size:12px;fill:var(--ink-2)">${esc(c)}</text>`;
    });
    return s + `<line class="axis" x1="${L}" x2="${W - R}" y1="${T + ih}" y2="${T + ih}"/></svg>`;
  });
}

/** Đường xu hướng. series: [{name, color, values[]}] */
export function lineChart(el, { labels, series, unit = "", height = 240, ariaLabel = "", integer = true }) {
  return mount(el, (W) => {
    const H = height, L = 40, R = 14, T = 16, B = 34, iw = W - L - R, ih = H - T - B;
    const max = niceMax(Math.max(integer ? 1 : 0, ...series.flatMap((s) => s.values)), integer);
    const n = labels.length, x = (i) => L + (n <= 1 ? iw / 2 : (iw * i) / (n - 1)), y = (v) => T + ih - (v / max) * ih;
    let s = `<svg ${NS} viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(ariaLabel)}">`;
    for (let i = 0; i <= 4; i++) {
      const yy = T + ih - (ih * i) / 4;
      s += `<line class="grid-l" x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}"/><text x="${L - 6}" y="${yy + 4}" text-anchor="end">${tick((max * i) / 4, max)}</text>`;
    }
    const step = Math.max(1, Math.ceil(n / Math.floor(iw / 56)));
    labels.forEach((lb, i) => { if (i % step === 0 || i === n - 1) s += `<text x="${x(i)}" y="${H - 12}" text-anchor="middle">${esc(lb)}</text>`; });
    series.forEach((sr) => {
      const pts = sr.values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
      if (n > 1 && series.length === 1) s += `<polygon points="${x(0)},${T + ih} ${pts} ${x(n - 1)},${T + ih}" fill="${sr.color}" opacity=".08"/>`;
      s += `<polyline points="${pts}" fill="none" stroke="${sr.color}" stroke-width="2.2" stroke-linejoin="round"/>`;
      sr.values.forEach((v, i) => {
        s += `<circle cx="${x(i)}" cy="${y(v)}" r="${n > 40 ? 2 : 3.5}" fill="var(--card)" stroke="${sr.color}" stroke-width="2"/>`;
        s += `<rect x="${x(i) - iw / n / 2}" y="${T}" width="${Math.max(6, iw / n)}" height="${ih}" fill="transparent" data-tip="<b>${esc(labels[i])}</b> · ${esc(sr.name)}: ${v}${unit}"/>`;
      });
      if (n <= 14 && integer && series.length === 1) sr.values.forEach((v, i) => { if (v) s += `<text class="val" x="${x(i)}" y="${y(v) - 8}" text-anchor="middle">${v}</text>`; });
    });
    return s + `<line class="axis" x1="${L}" x2="${W - R}" y1="${T + ih}" y2="${T + ih}"/></svg>`;
  });
}

/** Donut. items: [{label, value, fill}] */
export function donut(el, { items, center = "", sub = "", ariaLabel = "" }) {
  return mount(el, (W) => {
    const size = Math.min(220, W), r = size / 2 - 4, rin = r * 0.62, cx = size / 2, cy = size / 2;
    const total = items.reduce((a, b) => a + b.value, 0);
    let s = `<svg ${NS} viewBox="0 0 ${size} ${size}" style="max-width:${size}px;margin:0 auto" role="img" aria-label="${esc(ariaLabel)}">${PATTERNS}`;
    if (!total) s += `<circle cx="${cx}" cy="${cy}" r="${(r + rin) / 2}" fill="none" stroke="var(--line-2)" stroke-width="${r - rin}"/>`;
    let a0 = -Math.PI / 2;
    items.forEach((it) => {
      if (!it.value) return;
      const frac = it.value / total, a1 = a0 + frac * Math.PI * 2 - (frac === 1 ? 0.0001 : 0), large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (a, rr) => `${cx + rr * Math.cos(a)},${cy + rr * Math.sin(a)}`;
      s += `<path d="M${p(a0, r)} A${r},${r} 0 ${large} 1 ${p(a1, r)} L${p(a1, rin)} A${rin},${rin} 0 ${large} 0 ${p(a0, rin)}Z" fill="${it.fill}" stroke="var(--card)" stroke-width="2"
        data-tip="<b>${esc(it.label)}</b>: ${it.value} (${Math.round(frac * 100)}%)"/>`;
      if (frac > 0.07) { const am = (a0 + a1) / 2, rm = (r + rin) / 2; s += `<text x="${cx + rm * Math.cos(am)}" y="${cy + rm * Math.sin(am) + 4}" text-anchor="middle" style="fill:#fff;font-weight:700;font-size:11px">${Math.round(frac * 100)}%</text>`; }
      a0 = a1;
    });
    s += `<text x="${cx}" y="${cy + 2}" text-anchor="middle" style="font-size:24px;font-weight:700;fill:var(--ink)">${esc(center)}</text>
          <text x="${cx}" y="${cy + 20}" text-anchor="middle">${esc(sub)}</text></svg>`;
    return s;
  });
}

export function legend(items) {
  return `<div class="legend">${items.map((i) => `<span><i class="${i.cls || ""}" style="background:${i.color}"></i>${esc(i.label)}</span>`).join("")}</div>`;
}
