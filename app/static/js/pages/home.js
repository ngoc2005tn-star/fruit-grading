// Trang giới thiệu công khai (/).
import { icon, LOGO } from "../icons.js";
import { esc, settings } from "../util.js";
import { applyTheme } from "../app.js";
import { DEMO_SAMPLES } from "../services/demo-data.js";

const FRUITS = [
  { k: "apple", vi: "Táo", en: "Apple", d: "Quả tròn – đo đường kính ngang; đánh giá màu vỏ, vết dập, thâm." },
  { k: "tomato", vi: "Cà chua", en: "Tomato", d: "Quả tròn – đo đường kính; đánh giá độ đều màu, vết nứt, đốm." },
  { k: "mango", vi: "Xoài", en: "Mango", d: "Quả thuôn – đo chiều dài; đánh giá đốm đen, vết xước, độ đều màu." },
  { k: "banana", vi: "Chuối", en: "Banana", d: "Quả dài – đo chiều dài; đánh giá mức chín qua đốm nâu, vết dập." },
];
const STEPS = [
  ["upload", "Tải ảnh", "Tải ảnh lên hoặc chụp bằng camera; kiểm tra định dạng, dung lượng."],
  ["image", "Tiền xử lý", "Tách vùng quả, cắt và chuẩn hóa ảnh về kích thước đầu vào của mô hình."],
  ["cpu", "Nhận diện AI", "Mô hình học sâu xác định loại quả kèm độ tin cậy."],
  ["palette", "Đánh giá đặc trưng", "Mô hình chất lượng đánh giá ngoại quan; đo màu, hình dạng; đo kích thước nếu có vật chuẩn (thẻ ngân hàng)."],
  ["award", "Phân cấp", "Ghép chất lượng và kích cỡ theo tiêu chí để đề xuất cấp A/B/C, kèm giải thích."],
  ["save", "Lưu kết quả", "Lưu vào lịch sử, tổng hợp thống kê và xuất báo cáo CSV/JSON."],
];

export default async function home(view, ctx) {
  const p = ctx.config?.project || {};
  const mg = DEMO_SAMPLES.find((x) => x.sample_id === "mango").result.objects[0];
  const [bx0, by0, bx1, by1] = mg.bbox;
  const dark = () => settings.get().theme === "dark";
  view.innerHTML = `<div class="landing">
  <header class="lnav">
    <a class="brand" href="/" data-link style="padding:0">${LOGO}<span class="brand-text"><b>FruitGrade AI</b><small>Hệ thống phân loại trái cây thông minh</small></span></a>
    <nav aria-label="Mục trang chủ"><a href="#gioi-thieu">Giới thiệu</a><a href="#cong-nghe">Công nghệ</a><a href="#loai-trai-cay">Loại trái cây</a><a href="#huong-dan">Hướng dẫn</a></nav>
    <button class="btn ghost icon" id="thBtn" aria-label="Đổi giao diện sáng/tối">${icon(dark() ? "sun" : "moon")}</button>
    <a class="btn pri" href="/analysis" data-link>${icon("scan", "sm")}Bắt đầu phân loại</a>
  </header>

  <section id="gioi-thieu" class="lwrap hero">
    <div>
      <span class="pill ok">${icon("leaf", "sm")}Đồ án tốt nghiệp · Học sâu & Thị giác máy tính</span>
      <h1>Phân loại trái cây <em>thông minh</em> bằng AI</h1>
      <p class="lead">Nhận diện loại quả từ ảnh, đánh giá ngoại quan bằng mô hình học sâu, đo kích thước thực tế nhờ thẻ ngân hàng làm vật chuẩn và đề xuất cấp chất lượng thương mại A/B/C – kèm giải thích cho từng quyết định.</p>
      <div class="filters"><a class="btn pri lg" href="/analysis" data-link>${icon("scan", "sm")}Bắt đầu phân loại</a><a class="btn lg" href="#quy-trinh">Xem cách hoạt động ${icon("arrowRight", "sm")}</a></div>
      <div class="filters" style="margin-top:22px">
        <span class="pill">${icon("leaf", "sm")}4 loại quả</span><span class="pill">${icon("award", "sm")}3 cấp A · B · C</span><span class="pill">${icon("ruler", "sm")}Đo kích thước bằng thẻ chuẩn</span></div>
    </div>
    <figure class="hero-fig" style="margin:0">
      <img src="/static/img/mango.jpg" alt="Ảnh chụp một quả xoài xanh trên nền sáng" width="1200" height="900">
      <svg viewBox="0 0 1200 900" aria-hidden="true">
        <polygon points="${mg.segmentation_polygon.map((q) => q.join(",")).join(" ")}" fill="#15803D" fill-opacity=".14" stroke="#15803D" stroke-width="3" stroke-dasharray="14 9"/>
        <rect x="${bx0}" y="${by0}" width="${bx1 - bx0}" height="${by1 - by0}" fill="none" stroke="#15803D" stroke-width="5" rx="4"/>
        <rect x="${bx0}" y="${by0 - 56}" width="300" height="50" rx="10" fill="#15803D"/><text x="${bx0 + 18}" y="${by0 - 22}" fill="#fff" font-size="27" font-weight="700" font-family="Be Vietnam Pro, Segoe UI, sans-serif">Xoài · Loại A</text>
      </svg>
      <figcaption class="cap"><span class="pill demo">Minh họa – không phải kết quả mô hình</span></figcaption>
    </figure>
  </section>

  <section id="loai-trai-cay" class="sec" style="background:var(--card);border-top:1px solid var(--line);border-bottom:1px solid var(--line)"><div class="lwrap">
    <h2>Bốn nhóm trái cây được hỗ trợ</h2><p class="intro">Mô hình được huấn luyện trên bộ dữ liệu công khai gồm ảnh táo, cà chua, xoài và chuối, mỗi loại chia ba mức chất lượng ngoại quan.</p>
    <div class="fruits4">${FRUITS.map((f) => `<article class="card fruitcard"><div class="pic"><img src="/static/img/${f.k}.jpg" alt="Ảnh minh họa ${f.vi}" loading="lazy"></div>
      <div class="b"><h3>${f.vi} <span class="muted" style="font-weight:500;font-size:13px">${f.en}</span></h3><p>${f.d}</p></div></article>`).join("")}</div>
    <p class="small muted" style="margin:14px 0 0">Ảnh minh họa từ bộ dữ liệu công khai: Fruits-360 (CC BY-SA 4.0), Alphonso Mangoes và Banana ripening dataset trên Mendeley Data (CC BY 4.0). Không phải ảnh huấn luyện mô hình.</p>
  </div></section>

  <section id="quy-trinh" class="sec"><div class="lwrap">
    <h2>Quy trình xử lý</h2><p class="intro">Từ một bức ảnh đến đề xuất cấp thương mại có giải thích.</p>
    <div class="steps">${STEPS.map(([ic, t, d], i) => `<div class="card step"><div class="n">${i + 1}</div><h4>${t}</h4><p>${d}</p></div>`).join("")}</div>
  </div></section>

  <section id="cong-nghe" class="sec" style="background:var(--card);border-top:1px solid var(--line);border-bottom:1px solid var(--line)"><div class="lwrap">
    <h2>Công nghệ</h2><p class="intro">Kết hợp học sâu cho bài toán nhận diện – đánh giá và xử lý ảnh cổ điển cho bài toán đo lường.</p>
    <div class="tech3">
      <div class="card"><div class="stat" style="padding:0"><div class="ic">${icon("cpu")}</div></div><h3>Học sâu (Transfer Learning)</h3><p>Mạng nơ-ron tích chập MobileNetV3 huấn luyện lại trên dữ liệu trái cây: một mô hình nhận diện loại quả, một mô hình đánh giá chất lượng ngoại quan. Nhẹ, suy luận nhanh trên CPU.</p></div>
      <div class="card"><div class="stat" style="padding:0"><div class="ic">${icon("image")}</div></div><h3>Xử lý ảnh</h3><p>Tách vùng quả khỏi nền (GrabCut), trích xuất màu chủ đạo, tỉ lệ dài/rộng và độ tròn để mô tả đặc trưng ngoại quan.</p></div>
      <div class="card"><div class="stat" style="padding:0"><div class="ic">${icon("ruler")}</div></div><h3>Hiệu chuẩn kích thước</h3><p>Thẻ ngân hàng chuẩn ID-1 (85,6 × 53,98 mm) đặt cạnh quả cho tỉ lệ milimét/pixel (có thể dùng marker ArUco thay thế); khi không có vật chuẩn, hệ thống không suy ra kích thước thực tế.</p></div>
    </div>
  </div></section>

  <section id="huong-dan" class="sec"><div class="lwrap">
    <h2>Hướng dẫn chụp ảnh</h2><p class="intro">Ảnh tốt giúp kết quả đáng tin cậy hơn.</p>
    <div class="grid">
      ${[["camera", "Một quả mỗi ảnh", "Đặt quả ở giữa khung hình, nền trơn, khác màu quả."], ["sun", "Đủ ánh sáng", "Ánh sáng đều, tránh bóng đổ đậm và đèn flash chói."],
         ["target", "Đặt thẻ cạnh quả", "Mặt sau thẻ ngân hàng hoặc thẻ sinh viên, nằm phẳng, cách quả vài cm, không bị che, nền khác màu thẻ."], ["scan", "Chụp vuông góc", "Đặt điện thoại song song mặt bàn, chụp thẳng từ trên xuống."]]
        .map(([ic, t, d]) => `<div class="card s3" style="padding:18px"><div class="stat" style="padding:0"><div class="ic">${icon(ic)}</div></div><h4 style="margin:12px 0 4px">${t}</h4><p class="muted" style="margin:0;font-size:13px">${d}</p></div>`).join("")}
    </div>
    <div style="margin-top:26px"><a class="btn pri lg" href="/analysis" data-link>${icon("scan", "sm")}Bắt đầu phân loại</a> <a class="btn lg" href="/dashboard" data-link>Vào bảng điều khiển</a></div>
  </div></section>

  <footer class="lfoot"><div class="lwrap cols">
    <div><div class="filters" style="margin-bottom:8px">${LOGO.replace('class="mark"', 'class="mark" style="width:28px;height:28px"')}<b style="color:var(--ink)">FruitGrade AI</b></div>
      ${p.title ? `<div>Đồ án tốt nghiệp: ${esc(p.title)}</div>` : ""}
      ${p.student ? `<div>Sinh viên thực hiện: ${esc(p.student)}${p.student_id ? ` – ${esc(p.student_id)}` : ""}${p.class_name ? ` – ${esc(p.class_name)}` : ""}</div>` : ""}
      ${p.supervisor ? `<div>Giảng viên hướng dẫn: ${esc(p.supervisor)}</div>` : ""}</div>
    <div>Kết quả phân cấp là đề xuất dựa trên ngoại quan quan sát được, không thay thế kiểm định chính thức.<br>Ảnh minh họa: Fruits-360 (CC BY-SA 4.0); Mendeley Data (CC BY 4.0).</div>
  </div></footer></div>`;
  view.querySelector("#thBtn").onclick = (e) => {
    const t = dark() ? "light" : "dark"; settings.set({ theme: t }); applyTheme(t);
    e.currentTarget.innerHTML = icon(t === "dark" ? "sun" : "moon");
  };
  view.querySelectorAll('a[href^="#"]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); document.querySelector(a.getAttribute("href"))?.scrollIntoView({ behavior: "smooth" }); }));
}
