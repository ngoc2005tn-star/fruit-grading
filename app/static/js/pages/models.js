// Đánh giá mô hình AI (/models) – chỉ hiển thị số liệu thực nghiệm do backend đọc từ thư mục outputs/ và reports/.
import { icon } from "../icons.js";
import { esc, FRUIT_VI, QUALITY_VI, pct, num, int } from "../util.js";
import { emptyState, errorState, loadingState, alertBox } from "../components/ui.js";
import { lineChart, legend } from "../components/charts.js";

const CLS_VI = { ...FRUIT_VI, ...QUALITY_VI };
const AUG_VI = { A: "A · cơ bản", B: "B · + hình học", C: "C · + mô phỏng ảnh điện thoại", D: "D · C + MixUp", E: "E · thay nền" };
const ARCH = { mobilenet_v3_large: "MobileNetV3-Large", mobilenet_v3_small: "MobileNetV3-Small", efficientnet_b0: "EfficientNet-B0", resnet50: "ResNet-50", simple_cnn: "CNN tự xây (baseline)" };
const arch = (a) => ARCH[a] || a || "—";
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };

export default async function models(view, ctx) {
  view.innerHTML = `<div class="ph"><div><h1>Đánh giá mô hình AI</h1><p>Phiên bản mô hình, dữ liệu, chỉ số trên tập kiểm thử và so sánh các cấu hình – số liệu đọc trực tiếp từ kết quả huấn luyện.</p></div></div><div id="body">${loadingState()}</div>`;
  const body = view.querySelector("#body");
  let d; try { d = await ctx.svc.models(); } catch (e) { body.innerHTML = `<div class="card">${errorState({ title: "Không tải được thông tin mô hình", text: e.message })}</div>`; return; }
  if (d.demo || !d.models?.length) {
    body.innerHTML = `<div class="card">${emptyState({ title: "Chưa có dữ liệu thực nghiệm", ic: "cpu",
      text: "Chế độ demo không có kết quả huấn luyện. Hãy chạy backend có thư mục <code>outputs/</code> (kết quả từ Kaggle) để xem chỉ số thật. Trang này không hiển thị số liệu giả lập." })}</div>`;
    return;
  }
  const disposers = [];
  const card = (m) => {
    const x = m.metrics;
    return `<div class="card s6"><div class="card-h"><h3>${esc(m.task)}</h3><span class="pill ok">Đang dùng</span></div><div class="card-b">
      <div class="kv">
        <div><small>Kiến trúc</small><b style="font-size:14px">${esc(arch(m.architecture))}</b></div>
        <div><small>Ảnh đầu vào</small><b class="num">${m.input_size ? `${m.input_size} × ${m.input_size}` : "—"}</b></div>
        <div><small>Số lớp</small><b>${m.classes.length}</b><span class="small muted">${m.classes.map((c) => esc(CLS_VI[c] || c)).join(", ")}</span></div>
      </div>
      ${x ? `<div class="divider"></div><div class="kv">
        <div><small>Accuracy (test)</small><b class="num">${pct(x.test_acc, 1)}</b></div>
        <div><small>Macro F1-score (test)</small><b class="num">${num(x.test_macro_f1, 3)}</b></div>
        <div><small>Tham số</small><b class="num">${num(x.params / 1e6, 2)} M</b><span class="small muted">${num(x.file_mb, 1)} MB</span></div>
        <div><small>Suy luận CPU</small><b class="num">${num(x.cpu_latency_ms, 1)} ms</b><span class="small muted">1 ảnh, không tính đọc ảnh</span></div>
      </div><p class="small muted" style="margin:10px 0 0">Tệp: <code>${esc(m.file)}</code> · lần huấn luyện: <code>${esc(x.run)}</code>${x.aug ? ` · tăng cường ${esc(x.aug)}` : ""}${x.seed != null ? ` · seed ${x.seed}` : ""}${x.epochs_run ? ` · ${x.epochs_run} epoch` : ""}</p>`
        : alertBox("warn", "Không tìm thấy kết quả huấn luyện tương ứng trong outputs/.")}
    </div></div>`;
  };
  const perClass = (m) => !m.metrics?.per_class?.length ? "" : `<div class="card s6"><div class="card-h"><h3>Precision / Recall / F1 theo lớp</h3><span class="sub">${esc(m.task)} · tập test</span></div>
    <div class="tbl-wrap" style="margin-top:10px"><table class="tbl"><thead><tr><th>Lớp</th><th class="r">Precision</th><th class="r">Recall</th><th class="r">F1-score</th><th class="r">Số mẫu</th></tr></thead>
    <tbody>${m.metrics.per_class.map((r) => `<tr><td>${esc(CLS_VI[r.class] || r.class)}</td><td class="r num">${num(r.precision, 3)}</td><td class="r num">${num(r.recall, 3)}</td><td class="r num"><b>${num(r.f1, 3)}</b></td><td class="r num">${r.support}</td></tr>`).join("")}</tbody></table></div></div>`;

  // đánh giá chéo 5 phần, ảnh chụp liền nhau (<= 30 giây) luôn cùng một tập – số liệu mục 3.5 của báo cáo
  const CUM = [
    { bt: "Loại quả", th: "E · 224 px, 1 seed", acc: "95,6%", f1: "0,947", tc: "Acc ≥ 90%, F1 ≥ 0,88", dat: true },
    { bt: "Chất lượng (3 cấp)", th: "D · 320 px, 3 seed", acc: "78,2%", f1: "0,793", tc: "Acc ≥ 85%, F1 ≥ 0,80", dat: false },
  ];
  const cumHtml = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Bài toán</th><th>Cấu hình</th><th class="r">Accuracy</th><th class="r">Macro F1</th><th>Tiêu chí</th><th>Đánh giá</th></tr></thead><tbody>
    ${CUM.map((r) => `<tr><td>${r.bt}</td><td>${r.th}</td><td class="r num"><b>${r.acc}</b></td><td class="r num"><b>${r.f1}</b></td><td>${r.tc}</td><td>${r.dat ? '<span class="pill ok">Đạt</span>' : "<b>Chưa đạt</b>"}</td></tr>`).join("")}</tbody></table></div>
    <p class="small muted" style="margin:10px 0 0">Các chỉ số trên tập test ở trang này dùng cách chia ngẫu nhiên từng ảnh. Vì một quả thường có nhiều ảnh, cách chia đó cho kết quả cao hơn thực tế; bảng này là ước lượng thận trọng hơn cho quả mới.</p>`;

  // bảng so sánh: gộp các seed của cùng cấu hình -> trung bình ± độ lệch chuẩn
  const groups = {};
  (d.comparison || []).forEach((r) => { const k = [r.task, r.model, r.aug || "A", r.image_size || 224].join("|"); (groups[k] ||= []).push(r); });
  const deployed = new Set(d.models.map((m) => m.run));
  const comp = Object.values(groups).map((g) => ({ ...g[0], n: g.length, f1: mean(g.map((x) => x.test_macro_f1)), f1sd: sd(g.map((x) => x.test_macro_f1)),
    acc: mean(g.map((x) => x.test_acc)), tta: g[0].test_macro_f1_tta != null ? mean(g.map((x) => x.test_macro_f1_tta ?? x.test_macro_f1)) : null,
    lat: mean(g.map((x) => x.cpu_latency_ms)), used: g.some((x) => deployed.has(x.run)) }))
    .sort((a, b) => (a.task > b.task ? 1 : a.task < b.task ? -1 : b.f1 - a.f1));
  const TASK = { fruit: "Loại quả", grade: "Chất lượng (3 cấp)", joint: "Loại × cấp (12 lớp)" };

  const split = d.dataset_split;
  let splitHtml = alertBox("info", "Chưa có thông tin chia tập dữ liệu (cần tệp <code>data/processed/images/labels.csv</code> trên máy chủ).");
  if (split?.length) {
    const sum = (f) => split.filter(f).reduce((s, x) => s + x.n, 0);
    const fr = [...new Set(split.map((x) => x.fruit))];
    splitHtml = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Loại quả</th><th class="r">Train</th><th class="r">Validation</th><th class="r">Test</th><th class="r">Tổng</th></tr></thead><tbody>
      ${fr.map((f) => `<tr><td>${esc(FRUIT_VI[f] || f)}</td>${["train", "val", "test"].map((s) => `<td class="r num">${sum((x) => x.fruit === f && x.split === s)}</td>`).join("")}<td class="r num"><b>${sum((x) => x.fruit === f)}</b></td></tr>`).join("")}
      <tr><td><b>Tổng</b></td>${["train", "val", "test"].map((s) => `<td class="r num"><b>${sum((x) => x.split === s)}</b></td>`).join("")}<td class="r num"><b>${sum(() => true)}</b></td></tr></tbody></table></div>`;
  }
  const ext = d.external_tests || [];

  body.innerHTML = `<div class="grid">
    ${d.models.map(card).join("")}
    <div class="card s12"><div class="card-h"><h3>Kết quả khi chia theo cụm ảnh</h3><span class="sub">đánh giá chéo 5 phần · dùng để đối chiếu tiêu chí của đề tài</span></div><div class="card-b">${cumHtml}</div></div>
    <div class="card s12"><div class="card-h"><h3>Dữ liệu huấn luyện</h3><span class="sub">Bangladeshi Fruit Grade classification – 4 loại quả × 3 cấp, chia ngẫu nhiên 70/15/15 theo loại × cấp, đã loại ảnh trùng</span></div><div class="card-b">${splitHtml}</div></div>
    ${d.models.map(perClass).join("")}
    ${d.models.filter((m) => m.metrics?.history?.length).map((m, i) => `<div class="card s6"><div class="card-h"><h3>Loss theo epoch</h3><span class="sub">${esc(m.task)}</span></div>
      <div class="card-b"><div id="loss${i}"></div>${legend([{ label: "Train loss", color: "var(--info)" }, { label: "Validation loss", color: "var(--gc)" }])}</div></div>`).join("")}
    ${d.models.filter((m) => m.metrics?.has_confusion).map((m) => `<div class="card s6"><div class="card-h"><h3>Confusion matrix</h3><span class="sub">${esc(m.task)} · tập test</span></div>
      <div class="card-b" style="text-align:center"><img class="cm-img" src="${ctx.svc.confusionUrl(m.run)}" alt="Confusion matrix ${esc(m.task)}" loading="lazy"></div></div>`).join("")}
    <div class="card s12"><div class="card-h"><h3>So sánh các cấu hình đã huấn luyện</h3><span class="sub">trung bình trên các seed (± độ lệch chuẩn khi có ≥ 2 seed)</span></div>
      <div class="tbl-wrap" style="margin-top:10px"><table class="tbl"><thead><tr><th>Bài toán</th><th>Mô hình</th><th>Tăng cường</th><th class="r">Ảnh</th><th class="r">Seed</th><th class="r">Accuracy</th><th class="r">Macro F1</th><th class="r">F1 + TTA</th><th class="r">Tham số</th><th class="r">CPU (ms)</th></tr></thead>
      <tbody>${comp.map((r) => `<tr ${r.used ? 'style="background:var(--pri-soft)"' : ""}><td>${esc(TASK[r.task] || r.task)}</td><td>${esc(arch(r.model))}${r.used ? ` <span class="pill ok" style="padding:1px 7px">đang dùng</span>` : ""}</td>
        <td>${esc(AUG_VI[r.aug || "A"] || r.aug || "A")}</td><td class="r num">${r.image_size || 224}</td><td class="r num">${r.n}</td><td class="r num">${pct(r.acc, 1)}</td>
        <td class="r num"><b>${num(r.f1, 3)}</b>${r.f1sd != null ? ` <span class="muted">± ${num(r.f1sd, 3)}</span>` : ""}</td><td class="r num">${r.tta == null ? "—" : num(r.tta, 3)}</td>
        <td class="r num">${num(r.params / 1e6, 2)} M</td><td class="r num">${num(r.lat, 1)}</td></tr>`).join("")}</tbody></table></div></div>
    <div class="card s12"><div class="card-h"><h3>Kiểm thử trên ảnh ngoài tập huấn luyện</h3><span class="sub">nhận diện loại quả · ảnh từ bộ dữ liệu khác (Fruits-360, Mendeley)</span></div><div class="card-b">
      ${ext.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Lần chạy</th><th class="r">Số ảnh</th><th class="r">Accuracy</th>${["apple", "banana", "mango", "tomato"].map((f) => `<th class="r">F1 ${FRUIT_VI[f]}</th>`).join("")}</tr></thead>
        <tbody>${ext.map((e) => `<tr><td>${e.tta ? "Có TTA" : "Không TTA"} <span class="small muted">(${esc(e.name)})</span></td><td class="r num">${e.n_images ?? "—"}</td><td class="r num"><b>${pct(e.accuracy, 1)}</b></td>
          ${["apple", "banana", "mango", "tomato"].map((f) => { const p = e.per_class.find((x) => x.class === f); return `<td class="r num">${p ? num(p.f1, 3) : "—"}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`
        : `<p class="muted" style="margin:0">Chưa có kết quả. Chạy <code>python src/predict_folder.py</code> để tạo <code>reports/external*/report.txt</code>.</p>`}
    </div></div>
    <div class="s12">${alertBox("info", "<b>IoU / mAP:</b> không áp dụng – hệ thống dùng mô hình <b>phân loại</b>; vùng quả được tách bằng xử lý ảnh (GrabCut) và chưa có nhãn phân đoạn chuẩn để tính IoU. Độ chính xác đo kích thước (MAE, mm) cần ảnh có marker và số đo thước kẹp – chạy <code>src/eval_size.py</code>.")}</div>
  </div>`;
  d.models.filter((m) => m.metrics?.history?.length).forEach((m, i) => {
    const h = m.metrics.history;
    disposers.push(lineChart(body.querySelector("#loss" + i), { labels: h.map((x) => String(Math.round(x.epoch))), ariaLabel: "Loss theo epoch", integer: false,
      series: [{ name: "Train loss", color: "var(--info)", values: h.map((x) => +x.train_loss.toFixed(3)) }, { name: "Validation loss", color: "var(--gc)", values: h.map((x) => +x.val_loss.toFixed(3)) }] }));
  });
  return () => disposers.forEach((x) => x());
}
