// Cài đặt (/settings): giao diện, đơn vị, kết nối API, marker, tiêu chí phân cấp. Không lưu khóa bí mật ở frontend.
import { icon } from "../icons.js";
import { esc, settings, REF_OPTIONS } from "../util.js";
import { alertBox, toast, confirmModal } from "../components/ui.js";
import { criteriaEditor } from "../components/criteria.js";
import { ApiService } from "../services/api.js";
import { applyTheme } from "../app.js";

export default async function settingsPage(view, ctx) {
  const draw = () => {
    const s = settings.get();
    view.innerHTML = `
    <div class="ph"><div><h1>Cài đặt</h1><p>Tùy chọn lưu trên trình duyệt này. Không nhập khóa bí mật (API key) vào giao diện.</p></div>
      <div class="actions"><button class="btn danger" id="resetAll">${icon("refresh", "sm")}Khôi phục toàn bộ mặc định</button></div></div>
    <div class="grid">
      <div class="card s6"><div class="card-h"><h3>Giao diện & đơn vị</h3></div><div class="card-b" style="display:flex;flex-direction:column;gap:16px">
        <div class="field"><span>Chế độ hiển thị</span><div class="tabs" role="radiogroup" aria-label="Chế độ hiển thị" id="theme">
          <button role="radio" data-v="light" aria-selected="${s.theme !== "dark"}" aria-checked="${s.theme !== "dark"}">${icon("sun", "sm")}Sáng</button>
          <button role="radio" data-v="dark" aria-selected="${s.theme === "dark"}" aria-checked="${s.theme === "dark"}">${icon("moon", "sm")}Tối</button></div></div>
        <div class="field"><span>Đơn vị đo kích thước</span><div class="tabs" role="radiogroup" aria-label="Đơn vị đo" id="unit">
          <button role="radio" data-v="mm" aria-selected="${s.unit === "mm"}" aria-checked="${s.unit === "mm"}">Milimét (mm)</button>
          <button role="radio" data-v="cm" aria-selected="${s.unit === "cm"}" aria-checked="${s.unit === "cm"}">Xentimét (cm)</button></div></div>
      </div></div>

      <div class="card s6"><div class="card-h"><h3>Vật chuẩn đo kích thước</h3></div><div class="card-b" style="display:flex;flex-direction:column;gap:14px">
        <label class="field"><span>Vật chuẩn mặc định</span>
          <select class="select" id="refType">${REF_OPTIONS.map(([v, t]) => `<option value="${v}" ${s.referenceType === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        <p class="small muted" style="margin:0">Thẻ chuẩn ISO/IEC 7810 ID-1 (85,6 × 53,98 mm): thẻ ngân hàng, thẻ sinh viên, thẻ thành viên. Dùng <b>mặt sau</b>, không để lộ số thẻ; đặt thẻ trên nền khác màu, không bị quả che.</p>
        <label class="field" id="markerMmWrap" ${s.referenceType === "aruco" ? "" : "hidden"}><span>Chiều dài cạnh marker ArUco thực (mm) – đo lại bằng thước sau khi in</span>
          <input class="input num" type="number" id="markerMm" min="5" max="500" step="0.5" value="${s.markerSizeMm}" style="max-width:160px">
          <span class="small muted">ArUco DICT_4X4_50, id 0, cạnh 50 mm (tạo bằng <code>src/make_aruco.py</code>), in ở tỉ lệ 100%.</span></label>
      </div></div>

      <div class="card s12"><div class="card-h"><h3>Kết nối máy chủ AI</h3>
        ${ctx.svc.demo ? `<span class="pill demo">Chế độ demo</span>` : `<span class="pill ok">${icon("check", "sm")}Đã kết nối</span>`}</div><div class="card-b">
        <div class="grid" style="gap:14px">
          <label class="field s6"><span>Địa chỉ API (để trống = cùng máy chủ với giao diện)</span>
            <input class="input" id="apiBase" placeholder="vd: http://127.0.0.1:8000" value="${esc(s.apiBase)}"></label>
          <div class="field s6"><span>Chế độ</span><label class="check" style="margin-top:6px"><span class="switch"><input type="checkbox" id="forceDemo" ${s.forceDemo ? "checked" : ""}><i></i></span>Luôn dùng chế độ demo (không gọi backend)</label></div>
        </div>
        <div class="filters" style="margin-top:14px"><button class="btn" id="test">${icon("link", "sm")}Kiểm tra kết nối</button><button class="btn pri" id="saveApi">${icon("save", "sm")}Lưu & kết nối lại</button></div>
        <div id="apiMsg" style="margin-top:12px">${ctx.svc.demo ? alertBox("warn", `Chưa kết nối được API: ${esc(ctx.reason || "")}`) : alertBox("info", `Mô hình đang cấu hình: <b>${esc((ctx.health?.models || []).join(", "))}</b> · giới hạn tải ảnh ${ctx.health?.max_upload_mb ?? "—"} MB`)}</div>
        <details style="margin-top:12px"><summary class="small" style="cursor:pointer">Các endpoint API v1</summary>
          <pre class="small" style="background:var(--card-2);border:1px solid var(--line);border-radius:10px;padding:12px;overflow:auto;margin:8px 0 0">GET    /api/v1/health          trạng thái dịch vụ
GET    /api/v1/models          mô hình + số liệu thực nghiệm
POST   /api/v1/analyze         multipart: image, model_id?, reference_type? (card|aruco|none), marker_size_mm?, grading_profile?
GET    /api/v1/history         lịch sử đã lưu
POST   /api/v1/history         lưu kết quả {"analysis_id": "..."}
DELETE /api/v1/history/{id}    xóa bản ghi
Tài liệu tương tác: /api/docs</pre></details>
      </div></div>

      <div class="card s12"><div class="card-h"><h3>Tiêu chí phân cấp minh họa</h3><a class="btn ghost" href="/grading" data-link>Xem trang phân cấp ${icon("arrowRight", "sm")}</a></div><div class="card-b" id="editor"></div></div>
    </div>`;
    const $ = (q) => view.querySelector(q);
    const radio = (id, key, after) => ($(id).onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; settings.set({ [key]: b.dataset.v }); after && after(b.dataset.v); draw(); toast("Đã lưu tùy chọn."); });
    radio("#theme", "theme", applyTheme); radio("#unit", "unit");
    $("#refType").onchange = (e) => { settings.set({ referenceType: e.target.value }); $("#markerMmWrap").hidden = e.target.value !== "aruco"; toast("Đã lưu vật chuẩn mặc định."); };
    $("#markerMm").onchange = (e) => { const v = parseFloat(e.target.value); if (v >= 5 && v <= 500) { settings.set({ markerSizeMm: v }); toast("Đã lưu kích thước marker."); } else { e.target.value = settings.get().markerSizeMm; toast("Kích thước marker phải trong khoảng 5–500 mm.", "alert"); } };
    $("#test").onclick = async () => {
      const base = $("#apiBase").value.trim();
      $("#apiMsg").innerHTML = `<div class="filters"><span class="spin" style="width:18px;height:18px;border-width:2px"></span><span class="muted">Đang kiểm tra…</span></div>`;
      try { const h = await new ApiService(base).health(); $("#apiMsg").innerHTML = alertBox("info", `Kết nối thành công: ${esc(h.status)} · mô hình ${esc((h.models || []).join(", "))}`); }
      catch (e) { $("#apiMsg").innerHTML = alertBox("err", `Không kết nối được: ${esc(e.message)}`); }
    };
    $("#saveApi").onclick = async () => {
      settings.set({ apiBase: $("#apiBase").value.trim(), forceDemo: $("#forceDemo").checked });
      await ctx.reconnect(); toast(ctx.svc.demo ? "Đang ở chế độ demo." : "Đã kết nối máy chủ AI."); draw();
    };
    $("#resetAll").onclick = async () => {
      if (!(await confirmModal({ title: "Khôi phục toàn bộ mặc định?", text: "Giao diện, đơn vị, vật chuẩn, kết nối API và tiêu chí phân cấp sẽ trở về mặc định. Lịch sử không bị xóa.", ok: "Khôi phục" }))) return;
      settings.reset(); applyTheme("light"); await ctx.reconnect(); toast("Đã khôi phục mặc định."); draw();
    };
    criteriaEditor($("#editor"), ctx);
  };
  draw();
}
