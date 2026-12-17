// Phân cấp thương mại (/grading): thẻ A/B/C, tiêu chí theo từng loại quả, bảng quy tắc, chỉnh ngưỡng.
import { icon } from "../icons.js";
import { esc, FRUITS, FRUIT_VI, ROUND, GRADE_NAME, QUALITY_VI, SIZE_VI, num } from "../util.js";
import { alertBox } from "../components/ui.js";
import { LOOK, effective, criteriaEditor } from "../components/criteria.js";

export default async function grading(view, ctx) {
  let fruit = "apple";
  const rules = ctx.config?.grading?.rules || { grade1: { large: "A", medium: "A", small: "B" }, grade2: { large: "B", medium: "B", small: "C" }, grade3: { large: "C", medium: "C", small: "C" } };
  const noSize = ctx.config?.grading?.no_size || { grade1: "A", grade2: "B", grade3: "C" };
  const desc = { A: "Ngoại quan tốt, kích cỡ đạt chuẩn – phù hợp kênh tiêu thụ yêu cầu cao.", B: "Ngoại quan khá hoặc kích cỡ nhỏ – phù hợp tiêu thụ thông thường.", C: "Ngoại quan kém, nhiều khuyết điểm quan sát được – giá trị thấp hoặc chuyển chế biến." };
  view.innerHTML = `
    <div class="ph"><div><h1>Phân cấp thương mại</h1><p>Ba cấp A/B/C dựa trên ngoại quan (mô hình học sâu) và kích thước (khi có vật chuẩn – thẻ ngân hàng).</p></div></div>
    ${alertBox("warn", "<b>Tiêu chí minh họa của đồ án</b> – chưa phải quy chuẩn thương mại chính thức và không gắn với giá tiền thực tế. Phân cấp chỉ dựa trên <b>ngoại quan quan sát được</b>; không dùng để khẳng định an toàn thực phẩm, độ ngọt, chất lượng bên trong hay thời hạn sử dụng.")}
    <div class="gradecards" style="margin:20px 0">
      ${["A", "B", "C"].map((g) => `<div class="card gradecard g-${g}"><div class="pic"><img src="/static/img/grade_${g.toLowerCase()}.jpg" alt="Ảnh minh họa mức ngoại quan loại ${g}"></div>
        <div class="b"><div class="filters"><span class="badge g-${g}"><span class="sq">${g}</span>Loại ${g}</span><b>${GRADE_NAME[g]}</b></div><p class="muted" style="margin:8px 0 0;font-size:13px">${desc[g]}</p></div></div>`).join("")}
    </div>
    <p class="small muted" style="margin:-8px 0 20px">Ảnh minh họa: cùng một quả chuối ở ngày chín 1 → 2 → 4 (Banana ripening dataset, Mendeley Data, CC BY 4.0) – chỉ để minh họa mức ngoại quan, không phải dữ liệu huấn luyện.</p>
    <div class="grid">
      <div class="card s7"><div class="card-h"><h3>Tiêu chí theo loại quả</h3>
        <div class="tabs" role="tablist" id="ftabs">${FRUITS.map((f) => `<button role="tab" data-f="${f}" aria-selected="${f === fruit}">${FRUIT_VI[f]}</button>`).join("")}</div></div>
        <div class="card-b" id="crit"></div></div>
      <div class="card s5"><div class="card-h"><h3>Quy tắc ghép cấp</h3><span class="sub">chất lượng × kích cỡ → cấp</span></div><div class="card-b">
        <div class="tbl-wrap"><table class="tbl matrix"><thead><tr><th style="text-align:left">Chất lượng (mô hình)</th><th>Lớn</th><th>Vừa</th><th>Nhỏ</th><th>Chưa đo</th></tr></thead><tbody>
        ${["grade1", "grade2", "grade3"].map((q) => `<tr><td style="text-align:left">${QUALITY_VI[q]}</td>${["large", "medium", "small"].map((s) => `<td><span class="badge g-${rules[q][s]}"><span class="sq">${rules[q][s]}</span></span></td>`).join("")}
          <td><span class="badge g-${noSize[q]}"><span class="sq">${noSize[q]}</span></span></td></tr>`).join("")}</tbody></table></div>
        <p class="small muted" style="margin:10px 0 0">Nếu độ tin cậy nhận diện loại quả dưới ngưỡng tối thiểu, hệ thống trả về <b>“Chưa đủ dữ liệu”</b> thay vì gán cấp.</p></div></div>
      <div class="card s12"><div class="card-h"><h3>Cấu hình ngưỡng (chế độ demo / thử nghiệm)</h3><span class="sub">áp dụng cho các lần phân tích tiếp theo trên trình duyệt này</span></div><div class="card-b" id="editor"></div></div>
    </div>`;
  const drawCrit = () => {
    const e = effective(ctx), [lo, hi] = e.th[fruit], m = ROUND.has(fruit) ? "Đường kính" : "Chiều dài";
    view.querySelector("#crit").innerHTML = `<div class="tbl-wrap"><table class="tbl wrap"><thead><tr><th>Thông số</th>${["A", "B", "C"].map((g) => `<th><span class="badge g-${g}"><span class="sq">${g}</span>${GRADE_NAME[g]}</span></th>`).join("")}</tr></thead><tbody>
      <tr><td><b>Kích thước</b><br><span class="small muted">${m}, cần vật chuẩn</span></td><td>≥ ${num(lo, 0)} mm (Vừa/Lớn)</td><td>≥ ${num(lo, 0)} mm khi ngoại quan khá; hoặc &lt; ${num(lo, 0)} mm khi ngoại quan tốt</td><td>&lt; ${num(lo, 0)} mm khi ngoại quan khá; mọi cỡ khi ngoại quan kém</td></tr>
      <tr><td><b>Ngoại quan (mô hình)</b></td><td>${QUALITY_VI.grade1}</td><td>${QUALITY_VI.grade2}</td><td>${QUALITY_VI.grade3}</td></tr>
      <tr><td><b>Màu sắc, bề mặt, khuyết điểm</b><br><span class="small muted">mô tả minh họa</span></td>${["A", "B", "C"].map((g) => `<td>${esc(LOOK[fruit][g])}</td>`).join("")}</tr>
      <tr><td><b>Lớp kích cỡ</b></td><td colspan="3">${SIZE_VI.small}: &lt; ${num(lo, 0)} mm · ${SIZE_VI.medium}: ${num(lo, 0)}–${num(hi, 0)} mm · ${SIZE_VI.large}: ≥ ${num(hi, 0)} mm</td></tr>
      </tbody></table></div>
      <p class="small muted" style="margin:10px 0 0">Màu sắc và hình dạng được hệ thống <b>đo và hiển thị</b> trong kết quả nhưng chưa dùng làm tiêu chí tự động; tỷ lệ diện tích khuyết điểm chưa có vì mô hình hiện tại không phân đoạn khuyết điểm.</p>`;
  };
  view.querySelector("#ftabs").onclick = (e) => { const b = e.target.closest("[data-f]"); if (!b) return; fruit = b.dataset.f; view.querySelectorAll("#ftabs [data-f]").forEach((x) => x.setAttribute("aria-selected", x === b)); drawCrit(); };
  criteriaEditor(view.querySelector("#editor"), ctx, { onChange: drawCrit });
  drawCrit();
}
