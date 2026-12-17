// Lớp service: một giao diện chung cho backend thật (ApiService) và chế độ demo (DemoService).
// Kiểu dữ liệu: xem ./types.d.ts
import { settings } from "../util.js";
import { DEMO_SAMPLES } from "./demo-data.js";

/** @typedef {import('./types').AnalysisResult} AnalysisResult */
/** @typedef {import('./types').AnalyzeOptions} AnalyzeOptions */

export class ApiError extends Error {
  constructor(message, { status = 0, code = "" } = {}) { super(message); this.status = status; this.code = code; }
}

async function request(base, path, opt = {}, timeoutMs = 60000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
  let r;
  try { r = await fetch(base + path, { ...opt, signal: ctl.signal }); }
  catch (e) {
    throw new ApiError(e.name === "AbortError" ? "Máy chủ phản hồi quá lâu. Hãy thử lại." : "Không kết nối được máy chủ. Kiểm tra backend đã chạy chưa.", { code: "NETWORK" });
  } finally { clearTimeout(t); }
  let body = null;
  const text = await r.text();
  try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  if (!r.ok) throw new ApiError((body && body.detail) || `Lỗi máy chủ (${r.status}).`, { status: r.status });
  if (body == null) throw new ApiError("Máy chủ trả về phản hồi rỗng.", { status: r.status, code: "EMPTY" });
  return body;
}

/** Backend FastAPI thật – /api/v1/* */
export class ApiService {
  constructor(base = "") { this.base = base.replace(/\/$/, ""); this.demo = false; }
  health() { return request(this.base, "/api/v1/health", {}, 4000); }
  config() { return request(this.base, "/api/v1/config"); }
  models() { return request(this.base, "/api/v1/models"); }
  /** @param {Blob} image @param {AnalyzeOptions} opts @returns {Promise<AnalysisResult>} */
  async analyze(image, opts = {}) {
    if (!(image instanceof Blob)) throw new ApiError("Ảnh mẫu chỉ dùng trong chế độ demo.");
    const fd = new FormData();
    fd.append("image", image, image.name || "image.jpg");
    if (opts.model_id) fd.append("model_id", opts.model_id);
    if (opts.reference_type) fd.append("reference_type", opts.reference_type);
    if (opts.marker_size_mm != null) fd.append("marker_size_mm", String(opts.marker_size_mm));
    if (opts.grading_profile) fd.append("grading_profile", JSON.stringify(opts.grading_profile));
    const res = await request(this.base, "/api/v1/analyze", { method: "POST", body: fd }, 120000);
    if (!res || !Array.isArray(res.objects)) throw new ApiError("Phản hồi phân tích không đúng định dạng.", { code: "BAD_RESPONSE" });
    return res;
  }
  history() { return request(this.base, "/api/v1/history"); }
  save(result) {
    return request(this.base, "/api/v1/history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ analysis_id: result.id }) });
  }
  async remove(id) { await request(this.base, `/api/v1/history/${encodeURIComponent(id)}`, { method: "DELETE" }); }
  imageUrl(rec) { return `${this.base}/api/v1/history/${encodeURIComponent(rec.id)}/image`; }
  confusionUrl(run) { return `${this.base}/api/v1/models/${encodeURIComponent(run)}/confusion`; }
}

/** Chế độ demo: chỉ ảnh mẫu có kết quả minh họa; ảnh tự tải KHÔNG được gán kết quả giả. */
const HKEY = "fruitgrade.demo.history.v1";
export class DemoService {
  constructor() { this.demo = true; }
  async health() { return { status: "demo", demo: true, models: [], max_upload_mb: settings.get().maxUploadMb }; }
  async config() {
    return {
      project: {}, fruits: ["apple", "banana", "mango", "tomato"],
      grading: { rules: { grade1: { large: "A", medium: "A", small: "B" }, grade2: { large: "B", medium: "B", small: "C" }, grade3: { large: "C", medium: "C", small: "C" } },
                 no_size: { grade1: "A", grade2: "B", grade3: "C" } },
      defaults: { min_confidence: 0.6, marker_size_mm: 50, reference_type: "card", card_mm: [85.6, 53.98], max_upload_mb: 10,
                  thresholds_mm: { apple: [65, 75], tomato: [55, 70], banana: [150, 190], mango: [110, 135] },
                  measure: { apple: "width", tomato: "width", banana: "length", mango: "length" } },
    };
  }
  async models() { return { models: [], comparison: [], dataset_split: null, demo: true }; }
  samples() { return DEMO_SAMPLES; }
  async analyze(image) {
    const s = image && image.sample_id && DEMO_SAMPLES.find((x) => x.sample_id === image.sample_id);
    if (!s) throw new ApiError("Chưa kết nối mô hình AI. Ở chế độ demo chỉ xem trước được ảnh; hãy chạy backend để phân tích ảnh thật, hoặc chọn một ảnh mẫu.", { code: "NO_BACKEND" });
    await new Promise((r) => setTimeout(r, 500));
    const res = structuredClone(s.result);
    res.id = "DEMO-" + Date.now().toString(36).toUpperCase();
    res.created_at = new Date().toISOString();
    res.sample_id = s.sample_id;
    return res;
  }
  _read() { try { return JSON.parse(localStorage.getItem(HKEY) || "[]"); } catch { return []; } }
  _write(rows) {
    try { localStorage.setItem(HKEY, JSON.stringify(rows.slice(0, 300))); }
    catch { throw new ApiError("Bộ nhớ trình duyệt đã đầy, không lưu được kết quả."); }
  }
  async history() { return this._read(); }
  async save(result) {
    const rows = this._read();
    if (!rows.some((r) => r.id === result.id)) rows.unshift({ ...result, saved_at: new Date().toISOString() });
    this._write(rows); return result;
  }
  async remove(id) { this._write(this._read().filter((r) => r.id !== id)); }
  imageUrl(rec) { const s = DEMO_SAMPLES.find((x) => x.sample_id === rec.sample_id); return s ? s.image : ""; }
  confusionUrl() { return ""; }
}

/** Chọn service: thử kết nối backend, không được thì chuyển sang demo. */
export async function connect() {
  const st = settings.get();
  if (st.forceDemo) return { svc: new DemoService(), health: null, reason: "Bạn đã bật chế độ demo trong Cài đặt." };
  const api = new ApiService(st.apiBase || "");
  try {
    const health = await api.health();
    return { svc: api, health, reason: null };
  } catch (e) {
    return { svc: new DemoService(), health: null, reason: e.message };
  }
}
