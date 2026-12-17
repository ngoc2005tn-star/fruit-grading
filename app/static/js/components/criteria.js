// Tiêu chí phân cấp minh họa + bộ chỉnh ngưỡng (lưu ở trình duyệt, gửi kèm mỗi lần phân tích dưới dạng grading_profile).
import { icon } from "../icons.js";
import { esc, settings, FRUITS, FRUIT_VI, ROUND, num } from "../util.js";
import { toast, confirmModal } from "./ui.js";

/** Mô tả ngoại quan minh họa theo từng loại quả (đề xuất của đồ án, KHÔNG phải quy chuẩn chính thức). */
export const LOOK = {
  apple: { A: "Màu đặc trưng của giống, đều trên phần lớn bề mặt; vỏ nhẵn, không dập, không thâm; dáng cân đối.",
           B: "Màu chưa đều; vết xước hoặc đốm nhỏ không ảnh hưởng thịt quả; hơi méo.",
           C: "Dập, thâm, nứt hoặc đốm bệnh thấy rõ; méo nhiều." },
  tomato: { A: "Đỏ/hồng đều, vỏ căng bóng, không nứt; tròn đều.",
            B: "Màu chưa đều (còn mảng xanh/vàng); vết nhỏ quanh cuống.",
            C: "Nứt, dập, đốm thối hoặc mềm nhũn." },
  mango: { A: "Màu đều theo độ chín của giống; không đốm đen, không thâm; dáng thon đặc trưng.",
           B: "Ít đốm nhỏ hoặc vết xước; màu chưa đều.",
           C: "Nhiều đốm đen, dập, vỏ nhăn." },
  banana: { A: "Vàng (hoặc xanh-vàng) đều, ít hoặc không đốm nâu; nguyên vẹn đầu cuống.",
            B: "Đốm nâu rải rác (chín hơn); vài vết xước.",
            C: "Nhiều mảng nâu/đen, dập, quá chín." },
};

export function defaults(ctx) {
  const d = ctx.config?.defaults || {};
  return { min: d.min_confidence ?? 0.6, th: d.thresholds_mm || { apple: [65, 75], tomato: [55, 70], banana: [150, 190], mango: [110, 135] } };
}
export function effective(ctx) {
  const s = settings.get(), d = defaults(ctx);
  return { min: s.minConfidence ?? d.min, th: { ...d.th, ...(s.thresholdsMm || {}) } };
}

/** Bộ chỉnh: ngưỡng kích thước (mm) theo loại quả + ngưỡng tin cậy tối thiểu. */
export function criteriaEditor(host, ctx, { fruits = FRUITS, onChange } = {}) {
  const draw = () => {
    const e = effective(ctx);
    host.innerHTML = `
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Loại quả</th><th>Đại lượng</th><th class="r">Nhỏ &lt; (mm)</th><th class="r">Lớn ≥ (mm)</th></tr></thead><tbody>
      ${fruits.map((f) => `<tr><td><b>${FRUIT_VI[f]}</b></td><td class="muted">${ROUND.has(f) ? "Đường kính" : "Chiều dài"}</td>
        <td class="r"><input class="input num" type="number" step="1" min="1" max="500" data-f="${f}" data-i="0" value="${e.th[f][0]}" style="width:90px" aria-label="${FRUIT_VI[f]}: ngưỡng Nhỏ (mm)"></td>
        <td class="r"><input class="input num" type="number" step="1" min="1" max="500" data-f="${f}" data-i="1" value="${e.th[f][1]}" style="width:90px" aria-label="${FRUIT_VI[f]}: ngưỡng Lớn (mm)"></td></tr>`).join("")}
      </tbody></table></div>
      <div class="filters" style="margin-top:14px;justify-content:space-between">
        <label class="field" style="flex-direction:row;align-items:center;gap:10px"><span>Độ tin cậy nhận diện tối thiểu để phân cấp</span>
          <input class="input num" type="number" min="0.1" max="0.99" step="0.05" id="minConf" value="${e.min}" style="width:90px"></label>
        <span class="filters"><button class="btn" data-a="reset">${icon("refresh", "sm")}Khôi phục mặc định</button><button class="btn pri" data-a="save">${icon("save", "sm")}Lưu cấu hình</button></span>
      </div>
      <p class="small muted" style="margin:8px 0 0">Cấu hình lưu trên trình duyệt này và được gửi kèm mỗi lần phân tích. Mặc định của máy chủ: ${fruits.map((f) => `${FRUIT_VI[f]} ${defaults(ctx).th[f].join("/")} mm`).join(" · ")}; tin cậy ${num(defaults(ctx).min, 2)}.</p>`;
    host.querySelector('[data-a="save"]').onclick = () => {
      const th = { ...(settings.get().thresholdsMm || {}) };
      let bad = null;
      fruits.forEach((f) => {
        const a = parseFloat(host.querySelector(`[data-f="${f}"][data-i="0"]`).value), b = parseFloat(host.querySelector(`[data-f="${f}"][data-i="1"]`).value);
        if (!(a > 0 && b > a)) bad = FRUIT_VI[f]; else th[f] = [a, b];
      });
      const min = parseFloat(host.querySelector("#minConf").value);
      if (bad) return toast(`Ngưỡng của ${bad} không hợp lệ: cần 0 < Nhỏ < Lớn.`, "alert");
      if (!(min >= 0.1 && min <= 0.99)) return toast("Độ tin cậy tối thiểu phải trong khoảng 0,1 – 0,99.", "alert");
      settings.set({ thresholdsMm: th, minConfidence: min }) ? toast("Đã lưu cấu hình phân cấp.") : toast("Không lưu được (bộ nhớ trình duyệt bị chặn).", "alert");
      onChange && onChange();
    };
    host.querySelector('[data-a="reset"]').onclick = async () => {
      if (!(await confirmModal({ title: "Khôi phục tiêu chí mặc định?", text: "Các ngưỡng bạn đã chỉnh sẽ bị thay bằng giá trị mặc định của máy chủ.", ok: "Khôi phục" }))) return;
      settings.set({ thresholdsMm: null, minConfidence: defaults(ctx).min }); toast("Đã khôi phục mặc định."); draw(); onChange && onChange();
    };
  };
  draw();
}
