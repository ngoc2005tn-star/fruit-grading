// Dashboard (/dashboard) – Tổng quan hệ thống. KPI và biểu đồ dùng CHUNG một tập dữ liệu đã lọc.
import { icon } from "../icons.js";
import { esc, FRUITS, FRUIT_VI, GRADE_NAME, pct, int, dt, gradeBadge } from "../util.js";
import { statCard, emptyState, errorState, loadingState } from "../components/ui.js";
import { groupedBar, lineChart, donut, legend, GRADE_FILL } from "../components/charts.js";
import { aggregate, bucketize, filterRecords, rangeOf, objs, recTime } from "../components/stats.js";
import { openRecord } from "../components/record.js";

export default async function dashboard(view, ctx) {
  let preset = "30d", rows = [], disposers = [];
  view.innerHTML = `
    <div class="ph"><div><h1>Tổng quan hệ thống</h1><p>Số liệu từ các kết quả phân tích đã lưu.</p></div>
      <div class="actions">
        <label class="sr-only" for="period">Khoảng thời gian</label>
        <select class="select" id="period"><option value="7d">7 ngày qua</option><option value="30d" selected>30 ngày qua</option><option value="90d">90 ngày qua</option><option value="all">Toàn bộ</option></select>
        <a class="btn pri" href="/analysis" data-link>${icon("plus", "sm")}Phân tích mới</a>
      </div></div>
    <div id="body">${loadingState("Đang tải dữ liệu…")}</div>`;
  const body = view.querySelector("#body");

  try { rows = await ctx.svc.history(); }
  catch (e) { body.innerHTML = `<div class="card">${errorState({ title: "Không tải được lịch sử", text: e.message })}</div>`; return; }

  function draw() {
    disposers.forEach((d) => d()); disposers = [];
    const [from, to] = rangeOf(preset);
    const data = filterRecords(rows, { from, to });
    const a = aggregate(data);
    const status = ctx.svc.demo
      ? `<span class="pill demo">Chế độ demo</span><p class="small muted" style="margin:8px 0 0">Chưa kết nối backend AI: ${esc(ctx.reason || "")}</p>`
      : `<span class="pill ok">${icon("check", "sm")}Đang hoạt động</span><p class="small muted" style="margin:8px 0 0">Mô hình: ${esc((ctx.health?.models || []).join(", ") || "—")}<br>Kiểm tra lúc ${dt(ctx.health?.time)}</p>`;
    if (!rows.length) {
      body.innerHTML = `<div class="grid"><div class="card s8">${emptyState({ title: "Chưa có kết quả phân tích nào", ic: "scan",
        text: "Hãy phân tích ảnh đầu tiên: tải ảnh hoặc chụp ảnh một quả, bấm Phân tích, rồi <b>Lưu kết quả</b> – số liệu sẽ xuất hiện tại đây.",
        action: `<a class="btn pri" href="/analysis" data-link style="margin-top:8px">${icon("scan", "sm")}Phân tích ảnh đầu tiên</a>` })}</div>
        <div class="card card-b s4"><h3 style="margin:0 0 8px;font-size:15px">Trạng thái API / mô hình</h3>${status}</div></div>`;
      return;
    }
    const valid = a.objects || 1;
    body.innerHTML = `
      <div class="grid">
        <div class="s3">${statCard({ label: "Tổng ảnh đã phân tích", value: int(a.analyses), hint: `${int(a.objects)} quả · ${int(a.calibrated)} có đo kích thước`, ic: "image" })}</div>
        <div class="s3">${statCard({ label: "Tỷ lệ loại A", value: pct(a.total.A / valid, 1), hint: `${a.total.A}/${a.objects} quả đạt Cao cấp`, ic: "award", tone: "ga" })}</div>
        <div class="s3">${statCard({ label: "Tỷ lệ cần xem xét", value: pct(a.review / valid, 1), hint: "chưa đủ dữ liệu hoặc có cảnh báo", ic: "alert", tone: "gb" })}</div>
        <div class="s3">${statCard({ label: "Loại trái cây hỗ trợ", value: (ctx.config?.fruits || FRUITS).length, hint: FRUITS.map((f) => FRUIT_VI[f]).join(", "), ic: "leaf" })}</div>

        <div class="card s8"><div class="card-h"><h3>Phân cấp A/B/C theo loại quả</h3><span class="sub">số quả</span></div>
          <div class="card-b"><div id="cBar"></div>${legend([{ label: "Loại A · Cao cấp", color: "var(--ga)" }, { label: "Loại B · Tiêu chuẩn", color: "var(--gb)", cls: "pat-B" }, { label: "Loại C · Giá trị thấp", color: "var(--gc)", cls: "pat-C" }])}</div></div>
        <div class="card s4"><div class="card-h"><h3>Tỷ lệ phân cấp</h3><span class="sub">${a.objects} quả</span></div>
          <div class="card-b"><div id="cDonut"></div>${legend([{ label: `A: ${a.total.A}`, color: "var(--ga)" }, { label: `B: ${a.total.B}`, color: "var(--gb)", cls: "pat-B" }, { label: `C: ${a.total.C}`, color: "var(--gc)", cls: "pat-C" }, { label: `Chưa đủ dữ liệu: ${a.total.N}`, color: "var(--gn)" }])}</div></div>

        <div class="card s8"><div class="card-h"><h3>Xu hướng lượt phân tích</h3><span class="sub">lượt / ngày</span></div><div class="card-b"><div id="cLine"></div></div></div>
        <div class="card card-b s4"><h3 style="margin:0 0 8px;font-size:15px">Trạng thái API / mô hình</h3>${status}
          <div class="divider"></div><a href="/models" data-link class="small">Xem đánh giá mô hình ${icon("arrowRight", "sm")}</a></div>

        <div class="card s12"><div class="card-h"><h3>Kết quả gần đây</h3><a class="btn ghost" href="/history" data-link>Xem toàn bộ ${icon("arrowRight", "sm")}</a></div>
          <div class="tbl-wrap" style="margin-top:10px"><table class="tbl"><thead><tr><th>Mã</th><th></th><th>Thời gian</th><th>Loại quả</th><th class="r">Tin cậy</th><th>Cấp</th><th></th></tr></thead>
          <tbody>${data.slice(0, 8).map((r) => { const o = objs(r)[0] || {}; return `<tr class="click" data-id="${esc(r.id)}">
            <td class="num">${esc(r.id)}</td><td><img class="thumb" src="${ctx.svc.imageUrl(r)}" alt="" loading="lazy"></td><td class="num">${dt(r.created_at)}</td>
            <td>${esc(FRUIT_VI[o.fruit_type] || "—")}</td><td class="r num">${pct(o.confidence)}</td><td>${gradeBadge(o.grade)}</td>
            <td class="r"><button class="btn ghost" data-view="${esc(r.id)}">Chi tiết</button></td></tr>`; }).join("") ||
            `<tr><td colspan="7">${emptyState({ title: "Không có kết quả trong khoảng thời gian này", ic: "filter" })}</td></tr>`}</tbody></table></div></div>
      </div>`;
    disposers.push(groupedBar(body.querySelector("#cBar"), { categories: FRUITS.map((f) => FRUIT_VI[f]), ariaLabel: "Số quả loại A, B, C theo từng loại quả",
      series: ["A", "B", "C"].map((g) => ({ name: `Loại ${g} (${GRADE_NAME[g]})`, fill: GRADE_FILL[g], values: FRUITS.map((f) => a.byFruit[f][g]) })), unit: " quả" }));
    disposers.push(donut(body.querySelector("#cDonut"), { center: String(a.objects), sub: "quả", ariaLabel: "Tỷ lệ phân cấp",
      items: [{ label: "Loại A", value: a.total.A, fill: GRADE_FILL.A }, { label: "Loại B", value: a.total.B, fill: GRADE_FILL.B }, { label: "Loại C", value: a.total.C, fill: GRADE_FILL.C }, { label: "Chưa đủ dữ liệu", value: a.total.N, fill: "var(--gn)" }] }));
    const [f2] = rangeOf(preset);
    const b = bucketize(data, preset === "all" ? null : f2, to, preset === "90d" || preset === "all" ? "week" : "day");
    disposers.push(lineChart(body.querySelector("#cLine"), { labels: b.labels, series: [{ name: "Lượt phân tích", color: "var(--pri)", values: b.counts }], unit: " lượt", ariaLabel: "Số lượt phân tích theo thời gian" }));
    body.querySelectorAll("tr[data-id]").forEach((tr) => (tr.onclick = () => {
      const r = rows.find((x) => x.id === tr.dataset.id);
      openRecord(ctx, r, { onDeleted: (id) => { rows = rows.filter((x) => x.id !== id); draw(); } });
    }));
  }
  view.querySelector("#period").onchange = (e) => { preset = e.target.value; draw(); };
  draw();
  return () => disposers.forEach((d) => d());
}
