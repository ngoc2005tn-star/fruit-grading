// Drawer chi tiết một bản ghi lịch sử: ảnh gốc + ảnh kết quả (lớp phủ), thông số, mô hình, tiêu chí phân cấp.
import { icon } from "../icons.js";
import { esc, FRUIT_VI, ROUND, QUALITY_VI, SIZE_VI, pct, int, len, dt, gradeBadge, download } from "../util.js";
import { createViewer } from "./viewer.js";
import { openDrawer, confirmModal, toast } from "./ui.js";

export function openRecord(ctx, rec, { onDeleted } = {}) {
  const body = document.createElement("div");
  body.style.cssText = "display:flex;flex-direction:column;gap:16px";
  const o0 = (rec.objects || [])[0];
  body.innerHTML = `
    <div class="filters">${gradeBadge(o0?.grade)}${rec.demo ? `<span class="pill demo">DEMO · dữ liệu minh họa</span>` : ""}<span class="pill">${icon("clock", "sm")}${dt(rec.created_at)}</span></div>
    <div id="rv"></div>
    <div class="kv">
      <div><small>Mã phân tích</small><b class="num" style="font-size:14px">${esc(rec.id)}</b></div>
      <div><small>Thời gian xử lý</small><b class="num">${rec.inference_ms == null ? "—" : int(rec.inference_ms) + " ms"}</b></div>
      <div><small>Kích thước ảnh</small><b class="num" style="font-size:14px">${rec.image_width ? `${rec.image_width} × ${rec.image_height}` : "—"}</b></div>
      <div><small>Mô hình</small><b style="font-size:13px">${esc(rec.model_id || (rec.demo ? "Chế độ demo" : "—"))}</b></div>
    </div>
    ${(rec.objects || []).map((o, i) => {
      const m = o.measurement_mm || {}, round = ROUND.has(o.fruit_type);
      const size = !o.calibrated ? `<b class="na">Chưa đo được kích thước thực tế</b>`
        : round ? `<b class="num">Ø ${len(m.diameter) ?? "—"}</b>` : `<b class="num">${len(m.length) ?? "—"} × ${len(m.width) ?? "—"}</b>`;
      return `<div class="sect"><h4><span>${rec.objects.length > 1 ? `#${i + 1} · ` : ""}${esc(FRUIT_VI[o.fruit_type] || o.fruit_type)}</span>${gradeBadge(o.grade)}</h4>
        <div class="kv">
          <div><small>Tin cậy nhận diện</small><b class="num">${o.confidence == null ? "—" : pct(o.confidence)}</b></div>
          <div><small>Kích thước</small>${size}${o.size_class ? `<span class="small muted">${SIZE_VI[o.size_class]}</span>` : ""}</div>
          <div><small>Chất lượng (mô hình)</small><b style="font-size:13.5px">${o.quality ? esc(QUALITY_VI[o.quality.grade]) : `<span class="na">—</span>`}</b></div>
          <div><small>Màu · hình dạng</small><b style="font-size:13.5px">${esc(o.appearance?.color || "—")} · ${esc(o.appearance?.shape || "—")}</b></div>
        </div>
        <div style="margin-top:10px">${(o.grade_reasons || []).map((x) => `<div class="crit"><span class="ci ${x.passed === true ? "y" : x.passed === false ? "n" : "u"}">${icon(x.passed === true ? "check" : x.passed === false ? "x" : "minus", "sm")}</span><div><b>${esc(x.criterion)}</b><span>${esc(x.detail)}</span></div></div>`).join("")}</div>
      </div>`;
    }).join("")}
    ${(rec.warnings || []).length ? `<div class="small muted">${rec.warnings.map((w) => "⚠ " + esc(w)).join("<br>")}</div>` : ""}
    <div class="filters">
      <button class="btn" data-a="json">${icon("file", "sm")}Xuất JSON</button>
      <button class="btn danger" data-a="del">${icon("trash", "sm")}Xóa bản ghi</button>
    </div>`;
  const d = openDrawer({ title: "Chi tiết kết quả phân tích", body, onClose: () => v.destroy() });
  const v = createViewer(body.querySelector("#rv"), { labels: `<span class="pill">Ảnh đã lưu</span>` });
  const src = ctx.svc.imageUrl(rec);
  if (src) v.setImage(src, rec.image_width, rec.image_height).then(() => v.setResult(rec));
  body.querySelector('[data-a="json"]').onclick = () => download(`${rec.id}.json`, JSON.stringify(rec, null, 2), "application/json");
  body.querySelector('[data-a="del"]').onclick = async () => {
    const ok = await confirmModal({ title: "Xóa kết quả này?", text: `Bản ghi ${rec.id} và ảnh đã lưu sẽ bị xóa vĩnh viễn.`, ok: "Xóa", danger: true });
    if (!ok) return;
    try { await ctx.svc.remove(rec.id); toast("Đã xóa bản ghi."); d.close(); onDeleted && onDeleted(rec.id); }
    catch (e) { toast("Không xóa được: " + e.message, "alert"); }
  };
}
