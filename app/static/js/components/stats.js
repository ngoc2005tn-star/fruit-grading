// Tổng hợp số liệu từ lịch sử – MỘT nguồn dữ liệu cho Dashboard, Lịch sử và Báo cáo (luôn nhất quán với bộ lọc).
import { FRUITS } from "../util.js";

export const objs = (r) => r.objects || [];
export const recTime = (r) => new Date(r.created_at || r.saved_at || 0);
/** "Cần xem xét": chưa đủ dữ liệu để phân cấp, hoặc kết quả kèm cảnh báo. */
export const needsReview = (o, r) => !o.grade || (r.warnings || []).length > 0;

export function rangeOf(preset, from, to) {
  const end = new Date(); end.setHours(23, 59, 59, 999);
  const start = new Date(); start.setHours(0, 0, 0, 0);
  if (preset === "today") return [start, end];
  if (preset === "7d") { start.setDate(start.getDate() - 6); return [start, end]; }
  if (preset === "30d") { start.setDate(start.getDate() - 29); return [start, end]; }
  if (preset === "90d") { start.setDate(start.getDate() - 89); return [start, end]; }
  if (preset === "custom") {
    const a = from ? new Date(from + "T00:00:00") : new Date(0), b = to ? new Date(to + "T23:59:59.999") : end;
    return [a, b];
  }
  return [new Date(0), end];   // "all"
}

export function filterRecords(rows, { from, to, fruit, grade, q } = {}) {
  return rows.filter((r) => {
    const t = recTime(r);
    if (from && t < from) return false;
    if (to && t > to) return false;
    const os = objs(r);
    if (fruit && !os.some((o) => o.fruit_type === fruit)) return false;
    if (grade && !os.some((o) => (o.grade || "N") === grade)) return false;
    if (q) {
      const s = q.toLowerCase();
      if (!(r.id || "").toLowerCase().includes(s) && !os.some((o) => (o.fruit_type || "").includes(s))) return false;
    }
    return true;
  });
}

/** Nhóm theo ngày/tuần/tháng giữa from..to */
export function bucketize(rows, from, to, unit = "day") {
  if (!rows.length) return { labels: [], counts: [] };
  const minT = from && from.getTime() > 0 ? from : new Date(Math.min(...rows.map((r) => recTime(r).getTime())));
  const maxT = to || new Date();
  const key = (d) => {
    const x = new Date(d);
    if (unit === "month") return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`;
    if (unit === "week") { const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); }
    return x.toISOString().slice(0, 10);
  };
  const keys = [], seen = new Set();
  const cur = new Date(minT); cur.setHours(12, 0, 0, 0);
  let guard = 0;
  while (cur <= maxT && guard++ < 800) {
    const k = key(cur); if (!seen.has(k)) { seen.add(k); keys.push(k); }
    if (unit === "month") cur.setMonth(cur.getMonth() + 1, 1); else cur.setDate(cur.getDate() + (unit === "week" ? 7 : 1));
  }
  const counts = Object.fromEntries(keys.map((k) => [k, 0]));
  rows.forEach((r) => { const k = key(recTime(r)); if (k in counts) counts[k]++; });
  const fmt = (k) => unit === "month" ? `${k.slice(5)}/${k.slice(0, 4)}` : `${k.slice(8, 10)}/${k.slice(5, 7)}`;
  return { labels: keys.map((k) => (unit === "week" ? "Tuần " : "") + fmt(k)), counts: keys.map((k) => counts[k]) };
}

export function aggregate(rows) {
  const byFruit = Object.fromEntries(FRUITS.map((f) => [f, { A: 0, B: 0, C: 0, N: 0, n: 0, confSum: 0, confN: 0, sizes: [] }]));
  const total = { A: 0, B: 0, C: 0, N: 0 };
  let objects = 0, review = 0, calibrated = 0;
  rows.forEach((r) => objs(r).forEach((o) => {
    objects++;
    const g = o.grade || "N"; total[g]++;
    const f = byFruit[o.fruit_type]; if (f) {
      f[g]++; f.n++;
      if (o.confidence != null) { f.confSum += o.confidence; f.confN++; }
      const m = o.measurement_mm || {}; const v = m.diameter ?? m.length;
      if (o.calibrated && v != null) f.sizes.push(v);
    }
    if (needsReview(o, r)) review++;
    if (o.calibrated) calibrated++;
  }));
  return { analyses: rows.length, objects, review, calibrated, total, byFruit };
}
