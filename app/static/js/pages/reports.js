// Thống kê & báo cáo (/reports). Mọi con số tính từ cùng tập bản ghi đã lọc.
import { icon } from "../icons.js";
import { esc, FRUITS, FRUIT_VI, GRADE_NAME, pct, num, int, download, csv, len } from "../util.js";
import { statCard, emptyState, errorState, loadingState, alertBox } from "../components/ui.js";
import { groupedBar, lineChart, donut, legend, GRADE_FILL } from "../components/charts.js";
import { aggregate, bucketize, filterRecords, rangeOf } from "../components/stats.js";

export default async function reports(view, ctx) {
  const st = { preset: "30d", from: "", to: "", fruit: "", unit: "day" };
  let rows = [], disposers = [];
  view.innerHTML = `
    <div class="ph"><div><h1>Thống kê và báo cáo</h1><p>Tổng hợp kết quả phân loại theo thời gian và loại quả.</p></div>
      <div class="actions"><button class="btn" id="exp">${icon("download", "sm")}Xuất CSV</button></div></div>
    <div class="card card-b" style="margin-bottom:20px"><div class="filters">
      <div class="tabs" role="tablist" aria-label="Khoảng thời gian" id="presets">
        ${[["today", "Hôm nay"], ["7d", "7 ngày"], ["30d", "30 ngày"], ["90d", "90 ngày"], ["all", "Toàn bộ"], ["custom", "Tùy chọn"]].map(([k, l]) =>
          `<button role="tab" data-p="${k}" aria-selected="${k === st.preset}">${l}</button>`).join("")}</div>
      <span id="custom" class="filters" hidden>
        <input class="input" type="date" id="from" aria-label="Từ ngày"><span class="muted">→</span><input class="input" type="date" id="to" aria-label="Đến ngày"></span>
      <select class="select" id="unit" aria-label="Nhóm theo"><option value="day">Theo ngày</option><option value="week">Theo tuần</option><option value="month">Theo tháng</option></select>
      <select class="select" id="fruit" aria-label="Loại quả"><option value="">Tất cả loại quả</option>${FRUITS.map((f) => `<option value="${f}">${FRUIT_VI[f]}</option>`).join("")}</select>
    </div></div>
    <div id="body">${loadingState()}</div>`;
  const $ = (s) => view.querySelector(s), body = $("#body");
  try { rows = await ctx.svc.history(); } catch (e) { body.innerHTML = `<div class="card">${errorState({ title: "Không tải được dữ liệu", text: e.message })}</div>`; return; }

  const selected = () => { const [from, to] = rangeOf(st.preset, st.from, st.to); return { from, to, data: filterRecords(rows, { from, to, fruit: st.fruit }) }; };
  function draw() {
    disposers.forEach((d) => d()); disposers = [];
    const { from, to, data } = selected(), a = aggregate(data);
    if (!rows.length) { body.innerHTML = `<div class="card">${emptyState({ title: "Chưa có dữ liệu để thống kê", text: "Lưu kết quả phân tích để bắt đầu có báo cáo.", ic: "chart", action: `<a class="btn pri" href="/analysis" data-link>Phân tích ảnh</a>` })}</div>`; return; }
    if (!data.length) { body.innerHTML = `<div class="card">${emptyState({ title: "Không có dữ liệu trong khoảng đã chọn", text: "Hãy mở rộng khoảng thời gian hoặc bỏ lọc loại quả.", ic: "filter" })}</div>`; return; }
    const fr = st.fruit ? [st.fruit] : FRUITS;
    body.innerHTML = `<div class="grid">
      <div class="s3">${statCard({ label: "Tổng lượt phân tích", value: int(a.analyses), ic: "scan" })}</div>
      <div class="s3">${statCard({ label: "Số đối tượng (quả)", value: int(a.objects), ic: "target" })}</div>
      <div class="s3">${statCard({ label: "Chưa thể phân cấp", value: int(a.total.N), hint: pct(a.total.N / (a.objects || 1), 1) + " số quả", ic: "alert", tone: "gb" })}</div>
      <div class="s3">${statCard({ label: "Có đo kích thước", value: int(a.calibrated), hint: "ảnh có vật chuẩn", ic: "ruler", tone: "info" })}</div>
      <div class="card s8"><div class="card-h"><h3>Số lượng A/B/C theo loại quả</h3><span class="sub">đơn vị: quả</span></div>
        <div class="card-b"><div id="cBar"></div>${legend([{ label: "A · Cao cấp", color: "var(--ga)" }, { label: "B · Tiêu chuẩn", color: "var(--gb)", cls: "pat-B" }, { label: "C · Giá trị thấp", color: "var(--gc)", cls: "pat-C" }])}</div></div>
      <div class="card s4"><div class="card-h"><h3>Tỷ lệ phân cấp</h3></div><div class="card-b"><div id="cDonut"></div>
        ${legend([{ label: `A ${a.total.A}`, color: "var(--ga)" }, { label: `B ${a.total.B}`, color: "var(--gb)", cls: "pat-B" }, { label: `C ${a.total.C}`, color: "var(--gc)", cls: "pat-C" }, { label: `Chưa đủ dữ liệu ${a.total.N}`, color: "var(--gn)" }])}</div></div>
      <div class="card s12"><div class="card-h"><h3>Xu hướng lượt phân tích</h3><span class="sub">lượt / ${st.unit === "day" ? "ngày" : st.unit === "week" ? "tuần" : "tháng"}</span></div><div class="card-b"><div id="cLine"></div></div></div>
      <div class="card s12"><div class="card-h"><h3>Bảng tổng hợp theo loại quả</h3></div>
        <div class="tbl-wrap" style="margin-top:10px"><table class="tbl"><thead><tr><th>Loại quả</th><th class="r">Số quả</th><th class="r">A</th><th class="r">B</th><th class="r">C</th><th class="r">Chưa đủ dữ liệu</th><th class="r">Tỷ lệ A</th><th class="r">Tin cậy dự đoán TB</th><th class="r">Kích thước TB (đã đo)</th></tr></thead>
        <tbody>${fr.map((f) => { const b = a.byFruit[f], avg = b.sizes.length ? b.sizes.reduce((x, y) => x + y, 0) / b.sizes.length : null;
          return `<tr><td><b>${FRUIT_VI[f]}</b></td><td class="r num">${b.n}</td><td class="r num">${b.A}</td><td class="r num">${b.B}</td><td class="r num">${b.C}</td><td class="r num">${b.N}</td>
            <td class="r num">${b.n ? pct(b.A / b.n, 1) : "—"}</td><td class="r num">${b.confN ? pct(b.confSum / b.confN, 1) : "—"}</td><td class="r num">${avg == null ? "—" : len(avg) + ` (n=${b.sizes.length})`}</td></tr>`; }).join("")}</tbody></table></div>
        <div class="card-b" style="padding-top:12px">${alertBox("info", "“Tin cậy dự đoán” là xác suất mô hình gán cho lớp được chọn, <b>không phải độ chính xác</b>. Độ chính xác chỉ đo được trên tập kiểm thử có nhãn đúng – xem trang <a href=\"/models\" data-link>Đánh giá mô hình AI</a>.")}</div></div>
    </div>`;
    disposers.push(groupedBar($("#cBar"), { categories: fr.map((f) => FRUIT_VI[f]), unit: " quả", ariaLabel: "Số quả A B C theo loại quả",
      series: ["A", "B", "C"].map((g) => ({ name: `Loại ${g} (${GRADE_NAME[g]})`, fill: GRADE_FILL[g], values: fr.map((f) => a.byFruit[f][g]) })) }));
    disposers.push(donut($("#cDonut"), { center: String(a.objects), sub: "quả", ariaLabel: "Tỷ lệ phân cấp",
      items: [{ label: "Loại A", value: a.total.A, fill: GRADE_FILL.A }, { label: "Loại B", value: a.total.B, fill: GRADE_FILL.B }, { label: "Loại C", value: a.total.C, fill: GRADE_FILL.C }, { label: "Chưa đủ dữ liệu", value: a.total.N, fill: "var(--gn)" }] }));
    const bk = bucketize(data, st.preset === "all" ? null : from, to, st.unit);
    disposers.push(lineChart($("#cLine"), { labels: bk.labels, series: [{ name: "Lượt phân tích", color: "var(--pri)", values: bk.counts }], unit: " lượt", ariaLabel: "Xu hướng lượt phân tích" }));
  }
  $("#presets").onclick = (e) => {
    const b = e.target.closest("[data-p]"); if (!b) return;
    st.preset = b.dataset.p; view.querySelectorAll("#presets [data-p]").forEach((x) => x.setAttribute("aria-selected", x === b));
    $("#custom").hidden = st.preset !== "custom"; draw();
  };
  $("#from").onchange = (e) => { st.from = e.target.value; draw(); };
  $("#to").onchange = (e) => { st.to = e.target.value; draw(); };
  $("#unit").onchange = (e) => { st.unit = e.target.value; draw(); };
  $("#fruit").onchange = (e) => { st.fruit = e.target.value; draw(); };
  $("#exp").onclick = () => {
    const { data } = selected(), a = aggregate(data);
    if (!data.length) return;
    const fr = st.fruit ? [st.fruit] : FRUITS;
    download(`bao_cao_phan_loai_${new Date().toISOString().slice(0, 10)}.csv`, csv(fr.map((f) => ({ f, b: a.byFruit[f] })), [
      { label: "loai_qua", get: (x) => FRUIT_VI[x.f] }, { label: "so_qua", get: (x) => x.b.n }, { label: "loai_A", get: (x) => x.b.A }, { label: "loai_B", get: (x) => x.b.B },
      { label: "loai_C", get: (x) => x.b.C }, { label: "chua_du_du_lieu", get: (x) => x.b.N }, { label: "ty_le_A", get: (x) => (x.b.n ? (x.b.A / x.b.n).toFixed(4) : "") },
      { label: "tin_cay_du_doan_tb", get: (x) => (x.b.confN ? (x.b.confSum / x.b.confN).toFixed(4) : "") },
      { label: "kich_thuoc_tb_mm", get: (x) => (x.b.sizes.length ? (x.b.sizes.reduce((p, q) => p + q, 0) / x.b.sizes.length).toFixed(1) : "") },
      { label: "khoang_thoi_gian", get: () => st.preset === "custom" ? `${st.from || "..."}→${st.to || "..."}` : st.preset },
    ]), "text/csv;charset=utf-8");
  };
  draw();
  return () => disposers.forEach((d) => d());
}
