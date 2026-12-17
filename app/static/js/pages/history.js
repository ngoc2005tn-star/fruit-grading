// Lịch sử phân loại (/history): tìm kiếm, lọc, sắp xếp, phân trang, xuất CSV theo bộ lọc, drawer chi tiết, xóa có xác nhận.
import { icon } from "../icons.js";
import { esc, FRUITS, FRUIT_VI, ROUND, pct, int, len, dt, gradeBadge, download, csv, debounce } from "../util.js";
import { emptyState, errorState, loadingState, confirmModal, toast } from "../components/ui.js";
import { filterRecords, rangeOf, objs, recTime } from "../components/stats.js";
import { openRecord } from "../components/record.js";

const PAGE = 10;

export default async function historyPage(view, ctx) {
  const q0 = new URLSearchParams(location.search);
  const state = { q: "", fruit: "", grade: "", from: "", to: "", sort: "time", dir: -1, page: 1 };
  let rows = [];
  view.innerHTML = `
    <div class="ph"><div><h1>Lịch sử phân loại</h1><p>Các kết quả đã lưu. Nhấn vào một dòng để xem chi tiết.</p></div>
      <div class="actions"><button class="btn" id="exp">${icon("download", "sm")}Xuất CSV (theo bộ lọc)</button></div></div>
    <div class="card">
      <div class="card-b" style="padding-bottom:12px"><div class="filters">
        <label class="sr-only" for="q">Tìm kiếm</label>
        <div style="position:relative;flex:1;min-width:200px">${icon("search", "sm").replace('class="ico sm"', 'class="ico sm" style="position:absolute;left:10px;top:10px;color:var(--dim)"')}
          <input class="input" id="q" placeholder="Tìm theo mã phân tích hoặc loại quả (apple, mango…)" style="width:100%;padding-left:32px"></div>
        <select class="select" id="fruit" aria-label="Lọc loại quả"><option value="">Tất cả loại quả</option>${FRUITS.map((f) => `<option value="${f}">${FRUIT_VI[f]}</option>`).join("")}</select>
        <select class="select" id="grade" aria-label="Lọc cấp"><option value="">Tất cả cấp</option><option value="A">Loại A</option><option value="B">Loại B</option><option value="C">Loại C</option><option value="N">Chưa đủ dữ liệu</option></select>
        <label class="small muted" style="display:flex;align-items:center;gap:6px">Từ <input class="input" type="date" id="from" aria-label="Từ ngày"></label>
        <label class="small muted" style="display:flex;align-items:center;gap:6px">đến <input class="input" type="date" id="to" aria-label="Đến ngày"></label>
        <button class="btn ghost" id="reset">Xóa lọc</button>
      </div></div>
      <div id="tbl">${loadingState()}</div>
    </div>`;
  const $ = (s) => view.querySelector(s);

  try { rows = await ctx.svc.history(); }
  catch (e) { $("#tbl").innerHTML = errorState({ title: "Không tải được lịch sử", text: e.message, action: `<button class="btn" onclick="location.reload()">${icon("refresh", "sm")}Thử lại</button>` }); return; }

  const keyOf = { time: (r) => recTime(r).getTime(), conf: (r) => objs(r)[0]?.confidence ?? -1, grade: (r) => objs(r)[0]?.grade || "Z",
                  fruit: (r) => FRUIT_VI[objs(r)[0]?.fruit_type] || "", ms: (r) => r.inference_ms ?? -1, id: (r) => r.id };
  function current() {
    const [from, to] = state.from || state.to ? rangeOf("custom", state.from, state.to) : [null, null];
    const out = filterRecords(rows, { from, to, fruit: state.fruit, grade: state.grade, q: state.q.trim() });
    const k = keyOf[state.sort];
    return out.sort((a, b) => (k(a) > k(b) ? 1 : k(a) < k(b) ? -1 : 0) * state.dir);
  }
  const th = (k, label, cls = "") => `<th class="${cls}" aria-sort="${state.sort === k ? (state.dir > 0 ? "ascending" : "descending") : "none"}"><button data-sort="${k}">${label}${icon("sort", "sm")}</button></th>`;
  function sizeText(o) {
    if (!o?.calibrated) return `<span class="dim">—</span>`;
    const m = o.measurement_mm || {};
    return ROUND.has(o.fruit_type) ? `Ø ${len(m.diameter) ?? "—"}` : `${len(m.length) ?? "—"} × ${len(m.width) ?? "—"}`;
  }
  function draw() {
    const data = current(), pages = Math.max(1, Math.ceil(data.length / PAGE));
    state.page = Math.min(state.page, pages);
    const slice = data.slice((state.page - 1) * PAGE, state.page * PAGE);
    if (!rows.length) {
      $("#tbl").innerHTML = emptyState({ title: "Chưa có kết quả nào được lưu", ic: "history", text: "Sau khi phân tích, bấm <b>Lưu kết quả</b> để lưu vào lịch sử.",
        action: `<a class="btn pri" href="/analysis" data-link>${icon("scan", "sm")}Phân tích ảnh</a>` });
      return;
    }
    $("#tbl").innerHTML = `<div class="tbl-wrap"><table class="tbl"><thead><tr>
        ${th("id", "Mã phân tích")}<th>Ảnh</th>${th("time", "Thời gian")}${th("fruit", "Loại quả")}${th("conf", "Tin cậy", "r")}<th>Kích thước</th>${th("grade", "Cấp")}${th("ms", "Xử lý", "r")}<th></th></tr></thead>
      <tbody>${slice.map((r) => { const o = objs(r)[0] || {}; return `<tr class="click" data-id="${esc(r.id)}" tabindex="0">
        <td class="num">${esc(r.id)}${r.demo ? ` <span class="pill demo" style="padding:1px 6px">DEMO</span>` : ""}</td>
        <td><img class="thumb" src="${ctx.svc.imageUrl(r)}" alt="" loading="lazy"></td><td class="num">${dt(r.created_at)}</td>
        <td>${esc(FRUIT_VI[o.fruit_type] || "—")}${objs(r).length > 1 ? ` <span class="small muted">+${objs(r).length - 1}</span>` : ""}</td>
        <td class="r num">${pct(o.confidence)}</td><td class="num">${sizeText(o)}</td><td>${gradeBadge(o.grade)}</td>
        <td class="r num">${r.inference_ms == null ? "—" : int(r.inference_ms) + " ms"}</td>
        <td class="r"><button class="btn ghost icon" data-del="${esc(r.id)}" aria-label="Xóa ${esc(r.id)}" title="Xóa">${icon("trash", "sm")}</button></td></tr>`; }).join("")
        || `<tr><td colspan="9">${emptyState({ title: "Không tìm thấy kết quả phù hợp", text: "Thử thay đổi hoặc xóa bộ lọc.", ic: "filter" })}</td></tr>`}</tbody></table></div>
      <div class="pager"><span>${data.length ? `Hiển thị ${(state.page - 1) * PAGE + 1}–${Math.min(state.page * PAGE, data.length)} / ${data.length} kết quả` : "0 kết quả"}${data.length !== rows.length ? ` (lọc từ ${rows.length})` : ""}</span>
        <span class="filters"><button class="btn" id="prev" ${state.page <= 1 ? "disabled" : ""} aria-label="Trang trước">${icon("chevronLeft", "sm")}</button>
        <span class="num">Trang ${state.page}/${pages}</span><button class="btn" id="next" ${state.page >= pages ? "disabled" : ""} aria-label="Trang sau">${icon("chevronRight", "sm")}</button></span></div>`;
    view.querySelectorAll("[data-sort]").forEach((b) => (b.onclick = () => { const k = b.dataset.sort; state.dir = state.sort === k ? -state.dir : -1; state.sort = k; draw(); }));
    if ($("#prev")) $("#prev").onclick = () => { state.page--; draw(); };
    if ($("#next")) $("#next").onclick = () => { state.page++; draw(); };
    view.querySelectorAll("tr[data-id]").forEach((tr) => {
      const open = () => openRecord(ctx, rows.find((x) => x.id === tr.dataset.id), { onDeleted: removed });
      tr.onclick = (e) => { if (!e.target.closest("[data-del]")) open(); };
      tr.onkeydown = (e) => { if (e.key === "Enter") open(); };
    });
    view.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async (e) => {
      e.stopPropagation();
      const id = b.dataset.del;
      if (!(await confirmModal({ title: "Xóa kết quả này?", text: `Bản ghi ${id} và ảnh đã lưu sẽ bị xóa vĩnh viễn.`, ok: "Xóa", danger: true }))) return;
      try { await ctx.svc.remove(id); toast("Đã xóa bản ghi."); removed(id); } catch (err) { toast("Không xóa được: " + err.message, "alert"); }
    }));
  }
  function removed(id) { rows = rows.filter((x) => x.id !== id); draw(); }

  $("#q").oninput = debounce((e) => { state.q = e.target.value; state.page = 1; draw(); }, 200);
  ["fruit", "grade", "from", "to"].forEach((k) => ($("#" + k).onchange = (e) => { state[k] = e.target.value; state.page = 1; draw(); }));
  $("#reset").onclick = () => { Object.assign(state, { q: "", fruit: "", grade: "", from: "", to: "", page: 1 }); ["q", "fruit", "grade", "from", "to"].forEach((k) => ($("#" + k).value = "")); draw(); };
  $("#exp").onclick = () => {
    const data = current();
    if (!data.length) return toast("Không có bản ghi nào để xuất.", "info");
    const flat = data.flatMap((r) => objs(r).map((o) => ({ r, o })));
    download(`lich_su_phan_loai_${new Date().toISOString().slice(0, 10)}.csv`, csv(flat, [
      { label: "ma_phan_tich", get: (x) => x.r.id }, { label: "thoi_gian", get: (x) => x.r.created_at }, { label: "loai_qua", get: (x) => x.o.fruit_type },
      { label: "do_tin_cay", get: (x) => x.o.confidence }, { label: "cap", get: (x) => x.o.grade ?? "chua_du_du_lieu" },
      { label: "chat_luong_mo_hinh", get: (x) => x.o.quality?.grade }, { label: "da_hieu_chuan", get: (x) => x.o.calibrated },
      { label: "duong_kinh_mm", get: (x) => x.o.measurement_mm?.diameter }, { label: "chieu_dai_mm", get: (x) => x.o.measurement_mm?.length },
      { label: "chieu_rong_mm", get: (x) => x.o.measurement_mm?.width }, { label: "lop_kich_co", get: (x) => x.o.size_class },
      { label: "thoi_gian_xu_ly_ms", get: (x) => x.r.inference_ms }, { label: "demo", get: (x) => !!x.r.demo },
    ]), "text/csv;charset=utf-8");
  };
  draw();
  const want = q0.get("id"); if (want) { const r = rows.find((x) => x.id === want); if (r) openRecord(ctx, r, { onDeleted: removed }); }
}
