// Trang Phân tích trái cây (/analysis) – trang trọng tâm.
import { icon } from "../icons.js";
import { esc, settings, FRUIT_VI, FRUIT_EN, ROUND, GRADE_NAME, QUALITY_VI, SIZE_VI, pct, num, int, len, dt, bytes, download, csv, gradeBadge, REF_OPTIONS, refPayload, refLabel } from "../util.js";
import { createViewer } from "../components/viewer.js";
import { alertBox, emptyState, toast } from "../components/ui.js";

const OK_TYPES = ["image/jpeg", "image/png"];

export default async function analysisPage(view, ctx) {
  const st = settings.get();
  const maxMb = ctx.health?.max_upload_mb || st.maxUploadMb || 10;
  const demo = ctx.svc.demo;
  const samples = demo && ctx.svc.samples ? ctx.svc.samples() : [];
  const models = ctx.health?.models || [];

  view.innerHTML = `
  <div class="ph"><div><h1>Phân tích trái cây</h1>
    <p>Tải ảnh hoặc chụp bằng camera – hệ thống nhận diện loại quả, đánh giá ngoại quan, đo kích thước khi có vật chuẩn (thẻ ngân hàng) và đề xuất cấp thương mại.</p></div></div>
  <div style="display:grid;grid-template-columns:minmax(0,55fr) minmax(0,45fr);gap:20px;align-items:start" class="an-grid">
    <section class="card card-b" aria-label="Ảnh đầu vào">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px">
        <div class="tabs" role="tablist" aria-label="Nguồn ảnh">
          <button role="tab" id="tabUp" aria-selected="true" aria-controls="paneUp">${icon("upload", "sm")}Tải ảnh lên</button>
          <button role="tab" id="tabCam" aria-selected="false" aria-controls="paneCam">${icon("camera", "sm")}Camera</button>
        </div>
        <span class="small muted">JPG, JPEG, PNG · tối đa ${maxMb} MB</span>
      </div>

      <div id="paneUp" role="tabpanel" aria-labelledby="tabUp">
        <div id="viewerHost" style="position:relative"></div>
        <label class="dropzone" id="drop" for="file" tabindex="0" style="position:relative;aspect-ratio:4/3">
          <div class="art">${icon("upload", "lg")}</div><b>Kéo thả ảnh vào đây</b>
          <span>hoặc <u>chọn ảnh từ thiết bị</u> · mỗi ảnh nên có một quả, đủ sáng</span>
        </label>
        <input type="file" id="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" class="sr-only">
        <div id="fileInfo" class="fileinfo" style="margin-top:10px"></div>
        <div id="fileErr" style="margin-top:10px"></div>
        <div class="filters" id="fileActs" style="margin-top:10px" hidden>
          <label class="btn" for="file">${icon("image", "sm")}Thay ảnh</label>
          <button class="btn danger" id="clearBtn">${icon("trash", "sm")}Xóa ảnh</button>
        </div>
      </div>

      <div id="paneCam" role="tabpanel" aria-labelledby="tabCam" hidden>
        <div class="viewer"><div class="vp" style="cursor:default;background:#000"><video id="video" playsinline muted style="width:100%;height:100%;object-fit:contain"></video></div></div>
        <div id="camMsg" style="margin-top:10px"></div>
        <div class="filters" style="margin-top:10px">
          <button class="btn pri" id="camStart">${icon("play", "sm")}Bật camera</button>
          <button class="btn" id="camShot" disabled>${icon("camera", "sm")}Chụp ảnh</button>
          <button class="btn" id="camStop" disabled>${icon("stop", "sm")}Dừng camera</button>
        </div>
      </div>

      ${samples.length ? `<div class="sect" style="margin-top:16px"><h4><span>Ảnh mẫu minh họa <span class="pill demo">DEMO</span></span></h4>
        <div class="filters" id="samples">${samples.map((s) => `<button class="btn" data-sample="${s.sample_id}" title="${esc(s.title)}" style="padding:4px 10px 4px 4px">
          <img src="${s.image}" alt="" style="width:34px;height:34px;object-fit:cover;border-radius:7px">${esc(FRUIT_VI[s.sample_id])}</button>`).join("")}</div>
        <p class="small muted" style="margin:8px 0 0">Ảnh thật từ bộ dữ liệu công khai, kết quả được gán sẵn để trình diễn giao diện – không phải kết quả của mô hình AI.</p></div>` : ""}

      <div class="divider"></div>
      <div class="grid" style="gap:14px">
        <label class="field s6"><span>Mô hình</span>
          <select class="select" id="model" ${models.length ? "" : "disabled"}>
            ${models.length ? `<option value="">Mặc định: ${esc(models.join(" + "))}</option>` : `<option>Chưa kết nối mô hình (chế độ demo)</option>`}
          </select></label>
        <div class="field s6"><span>Vật chuẩn đo kích thước</span>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <select class="select" id="refType" style="flex:1;min-width:200px" aria-label="Vật chuẩn đo kích thước">
              ${REF_OPTIONS.map(([v, t]) => `<option value="${v}" ${st.referenceType === v ? "selected" : ""}>${t}</option>`).join("")}</select>
            <label class="check small muted" id="markerMmWrap" ${st.referenceType === "aruco" ? "" : "hidden"}>cạnh <input class="input num" id="markerMm" type="number" min="5" max="500" step="0.5" value="${st.markerSizeMm}" style="width:84px" aria-label="Chiều dài cạnh marker thực (mm)"> mm</label>
          </div>
          <span class="small muted" id="refHint">${refHint(st.referenceType)}</span></div>
      </div>
      <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap">
        <button class="btn pri lg" id="runBtn" disabled style="flex:1">${icon("sparkle", "sm")}<span>Phân tích trái cây</span></button>
        ${samples.length ? `<button class="btn lg" id="demoBtn">${icon("play", "sm")}Chạy mẫu minh họa</button>` : ""}
      </div>
      <div id="runErr" style="margin-top:12px"></div>
    </section>

    <section class="card card-b" id="result" aria-live="polite" aria-label="Kết quả phân tích">
      ${emptyState({ title: "Chưa có kết quả", text: demo ? "Chọn một ảnh mẫu và bấm <b>Chạy mẫu minh họa</b>, hoặc kết nối backend để phân tích ảnh thật." : "Tải ảnh hoặc chụp ảnh quả, sau đó bấm <b>Phân tích trái cây</b>.", ic: "scan" })}
    </section>
  </div>
  <style>@media (max-width:1100px){.an-grid{grid-template-columns:1fr !important}}</style>`;

  const $ = (s) => view.querySelector(s);
  const viewer = createViewer($("#viewerHost"));
  viewer.root.hidden = true;
  let current = null;           // {blob, url, name, type, size, w, h, sample}
  let result = null, selected = 0, saved = false, stream = null, busy = false;

  // ------------------------------------------------------------ chọn ảnh
  const setErr = (el, html) => ($(el).innerHTML = html ? alertBox("err", html) : "");
  async function useBlob(blob, name, sample = null) {
    setErr("#fileErr", ""); setErr("#runErr", "");
    const ext = (name.split(".").pop() || "").toLowerCase();
    if (!sample) {
      if (!OK_TYPES.includes(blob.type) && !["jpg", "jpeg", "png"].includes(ext))
        return setErr("#fileErr", `Tệp <b>${esc(name)}</b> không đúng định dạng. Chỉ hỗ trợ JPG, JPEG, PNG.`);
      if (blob.size > maxMb * 1024 * 1024) return setErr("#fileErr", `Tệp nặng ${bytes(blob.size)}, vượt giới hạn ${maxMb} MB.`);
    }
    const url = sample ? sample.image : URL.createObjectURL(blob);
    const probe = new Image(); probe.src = url;
    try { await probe.decode(); } catch { return setErr("#fileErr", "Không đọc được nội dung ảnh (tệp hỏng hoặc không phải ảnh)."); }
    if (current && current.url.startsWith("blob:")) URL.revokeObjectURL(current.url);
    current = { blob, url, name, type: sample ? "image/jpeg" : blob.type || ext, size: blob?.size, w: probe.naturalWidth, h: probe.naturalHeight, sample };
    result = null; saved = false; renderResultEmpty();
    $("#drop").hidden = true; viewer.root.hidden = false; $("#fileActs").hidden = false;
    viewer.setLabels(sample ? `<span class="pill demo">DEMO · ẢNH MẪU</span>` : `<span class="pill">Ảnh gốc</span>`);
    await viewer.setImage(url); viewer.setResult(null);
    $("#fileInfo").innerHTML = `<span>Tệp: <b>${esc(name)}</b></span><span>Định dạng: <b>${esc((current.type || "").replace("image/", "").toUpperCase())}</b></span>
      <span>Kích thước: <b>${current.w} × ${current.h} px</b></span>${current.size ? `<span>Dung lượng: <b>${bytes(current.size)}</b></span>` : ""}`;
    $("#runBtn").disabled = false;
    if (demo && !sample) setErr("#runErr", "Chưa kết nối mô hình AI – ảnh chỉ được xem trước. Hãy chạy backend (xem Cài đặt) hoặc dùng <b>ảnh mẫu minh họa</b>.");
  }
  function clearImage() {
    if (current && current.url.startsWith("blob:")) URL.revokeObjectURL(current.url);
    current = null; result = null; $("#file").value = ""; $("#fileInfo").innerHTML = ""; setErr("#fileErr", ""); setErr("#runErr", "");
    viewer.root.hidden = true; $("#drop").hidden = false; $("#fileActs").hidden = true; $("#runBtn").disabled = true; renderResultEmpty();
  }
  $("#file").onchange = (e) => { const f = e.target.files[0]; if (f) useBlob(f, f.name); };
  $("#clearBtn").onclick = clearImage;
  const drop = $("#drop");
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => { const f = e.dataTransfer.files[0]; if (f) useBlob(f, f.name); });
  drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#file").click(); } });
  view.querySelectorAll("[data-sample]").forEach((b) => (b.onclick = () => {
    const s = samples.find((x) => x.sample_id === b.dataset.sample); switchTab("up"); useBlob(null, s.title, s);
  }));
  if ($("#demoBtn")) $("#demoBtn").onclick = async () => {
    if (!current?.sample) { const s = samples[0]; switchTab("up"); await useBlob(null, s.title, s); }
    run();
  };

  // ------------------------------------------------------------ camera
  function switchTab(which) {
    const up = which === "up";
    $("#tabUp").setAttribute("aria-selected", up); $("#tabCam").setAttribute("aria-selected", !up);
    $("#paneUp").hidden = !up; $("#paneCam").hidden = up;
    if (up) stopCam();
  }
  $("#tabUp").onclick = () => switchTab("up"); $("#tabCam").onclick = () => switchTab("cam");
  view.querySelector('[role="tablist"]').addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") { const cam = $("#tabCam").getAttribute("aria-selected") !== "true"; switchTab(cam ? "cam" : "up"); (cam ? $("#tabCam") : $("#tabUp")).focus(); }
  });
  const camMsg = (kind, html) => ($("#camMsg").innerHTML = html ? alertBox(kind, html) : "");
  async function startCam() {
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
      return camMsg("warn", "Trình duyệt không hỗ trợ camera ở địa chỉ này (cần <b>localhost</b> hoặc <b>https</b>). Hãy dùng thẻ <b>Tải ảnh lên</b>.");
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, facingMode: "environment" }, audio: false });
      const v = $("#video"); v.srcObject = stream; await v.play();
      camMsg("", ""); $("#camShot").disabled = false; $("#camStop").disabled = false; $("#camStart").disabled = true;
    } catch (e) {
      camMsg("err", e.name === "NotAllowedError" ? "Bạn đã từ chối quyền dùng camera. Cấp quyền trong thanh địa chỉ trình duyệt rồi thử lại, hoặc dùng <b>Tải ảnh lên</b>."
        : e.name === "NotFoundError" ? "Không tìm thấy camera trên thiết bị. Hãy dùng <b>Tải ảnh lên</b>." : "Không mở được camera: " + esc(e.message));
    }
  }
  function stopCam() {
    if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null;
    const v = $("#video"); if (v) v.srcObject = null;
    if ($("#camShot")) { $("#camShot").disabled = true; $("#camStop").disabled = true; $("#camStart").disabled = false; }
  }
  $("#camStart").onclick = startCam; $("#camStop").onclick = stopCam;
  $("#camShot").onclick = async () => {
    const v = $("#video"); if (!v.videoWidth) return;
    const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext("2d").drawImage(v, 0, 0);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.92));
    stopCam(); switchTab("up");
    await useBlob(new File([blob], `camera_${Date.now()}.jpg`, { type: "image/jpeg" }), `camera_${new Date().toLocaleTimeString("vi-VN")}.jpg`);
    toast("Đã chụp ảnh. Bấm “Phân tích trái cây” để xử lý, hoặc mở lại Camera để chụp lại.", "camera");
  };

  // ------------------------------------------------------------ tùy chọn
  $("#refType").onchange = (e) => {
    const v = e.target.value; settings.set({ referenceType: v });
    $("#markerMmWrap").hidden = v !== "aruco"; $("#refHint").textContent = refHint(v);
  };
  $("#markerMm").onchange = (e) => { const v = parseFloat(e.target.value); if (v >= 5 && v <= 500) settings.set({ markerSizeMm: v }); else e.target.value = settings.get().markerSizeMm; };

  // ------------------------------------------------------------ phân tích
  async function run() {
    if (!current || busy) return;
    busy = true; setErr("#runErr", "");
    const btn = $("#runBtn"); btn.disabled = true; btn.innerHTML = `<span class="spin"></span><span>Đang phân tích…</span>`;
    $("#result").innerHTML = `<div class="state"><div class="spin"></div><h3>Đang phân tích ảnh</h3><p>Tiền xử lý → nhận diện loại quả → đánh giá ngoại quan → đo kích thước → phân cấp</p></div>`;
    try {
      const s = settings.get();
      const profile = { min_confidence: s.minConfidence };
      if (s.thresholdsMm) profile.thresholds_mm = s.thresholdsMm;
      result = await ctx.svc.analyze(current.sample ? { sample_id: current.sample.sample_id } : current.blob,
        { model_id: $("#model").value || undefined, ...refPayload(settings.get()), grading_profile: profile });
      if (!result.objects?.length) throw new Error("Không phát hiện được quả nào trong ảnh. Hãy chụp lại với một quả ở giữa khung hình.");
      selected = 0; saved = false;
      viewer.setLabels(result.demo ? `<span class="pill demo">DEMO</span><span class="pill">Ảnh AI</span>` : `<span class="pill ok">Ảnh AI</span>`);
      viewer.setResult(result, selected);
      renderResult();
    } catch (e) {
      renderResultEmpty();
      setErr("#runErr", `${esc(e.message)} <button class="btn" id="retry" style="margin-left:6px;padding:3px 10px">${icon("refresh", "sm")}Thử lại</button>`);
      const r = $("#retry"); if (r) r.onclick = run;
    } finally {
      busy = false; btn.disabled = !current; btn.innerHTML = `${icon("sparkle", "sm")}<span>Phân tích trái cây</span>`;
    }
  }
  $("#runBtn").onclick = run;

  // ------------------------------------------------------------ kết quả
  function renderResultEmpty() {
    $("#result").innerHTML = emptyState({ title: "Chưa có kết quả", text: current ? "Bấm <b>Phân tích trái cây</b> để xử lý ảnh đã chọn." : "Tải ảnh hoặc chụp ảnh quả để bắt đầu.", ic: "scan" });
    viewer.setResult(null);
  }
  function renderResult() {
    const r = result, o = r.objects[selected], g = o.grade, round = ROUND.has(o.fruit_type), m = o.measurement_mm || {};
    const sizeRows = o.calibrated
      ? (round ? [["Đường kính", m.diameter]] : [["Chiều dài", m.length], ["Chiều rộng", m.width]])
      : [];
    const ap = o.appearance || {};
    const reasonIc = (p) => p === true ? `<span class="ci y">${icon("check", "sm")}</span>` : p === false ? `<span class="ci n">${icon("x", "sm")}</span>` : `<span class="ci u">${icon("minus", "sm")}</span>`;
    const bars = (probs, names) => Object.entries(probs || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) =>
      `<div class="bar"><div class="l"><span>${esc(names[k] || k)}</span><span class="num">${pct(v)}</span></div><div class="t"><div class="f" style="width:${(v * 100).toFixed(1)}%"></div></div></div>`).join("");
    $("#result").innerHTML = `
      ${r.objects.length > 1 ? `<div class="objlist" role="tablist" aria-label="Chọn quả" style="margin-bottom:12px">${r.objects.map((x, i) =>
        `<button class="btn ${i === selected ? "pri" : ""}" data-obj="${i}" role="tab" aria-selected="${i === selected}">#${i + 1} ${esc(FRUIT_VI[x.fruit_type])}</button>`).join("")}</div>` : ""}
      <div class="result-hero g-${g || "N"}">
        <div class="grade-big">${g ? `${g}<small>CẤP</small>` : `Chưa đủ<br>dữ liệu`}</div>
        <div style="min-width:0">
          <h2>${esc(FRUIT_VI[o.fruit_type] || o.fruit_type)} <span class="muted" style="font-weight:500;font-size:14px">(${esc(FRUIT_EN[o.fruit_type] || "")})</span></h2>
          <p>${g ? `Đề xuất <b>Loại ${g} – ${GRADE_NAME[g]}</b> theo tiêu chí ngoại quan của dự án` : "Chưa đủ dữ liệu để đề xuất cấp thương mại"}</p>
          <div class="filters" style="margin-top:8px">${r.demo ? `<span class="pill demo">DEMO · Dữ liệu minh họa</span>` : ""}
            <span class="pill" title="Độ tin cậy nhận diện loại quả">${icon("target", "sm")}Tin cậy nhận diện: ${o.confidence == null ? "—" : pct(o.confidence)}</span>
            <span class="pill">${icon("clock", "sm")}${r.inference_ms == null ? "—" : int(r.inference_ms) + " ms"}</span></div>
        </div>
      </div>

      <div class="sect" style="margin-top:14px"><h4><span>${icon("ruler", "sm")} Kích thước</span>
        ${o.calibrated ? `<span class="pill ok">Đã hiệu chuẩn · ${esc(refLabel(r.marker))}</span>` : `<span class="pill">Chưa hiệu chuẩn</span>`}</h4>
        ${o.calibrated ? `<div class="kv">${sizeRows.map(([k, v]) => `<div><small>${k}</small>${v == null ? `<b class="na">Chưa có dữ liệu</b>` : `<b class="num">${len(v)}</b>`}</div>`).join("")}
          <div><small>Lớp kích cỡ</small><b>${o.size_class ? SIZE_VI[o.size_class] : `<span class="na">—</span>`}</b></div></div>`
          : `<p class="muted" style="margin:0;font-size:13px">Chưa đo được kích thước thực tế. ${r.marker && !r.marker.detected && r.marker.type ? (r.marker.type === "aruco" ? "Không tìm thấy marker ArUco trong ảnh – đặt marker cạnh quả, cùng mặt phẳng, rồi chụp lại vuông góc." : "Không tìm thấy thẻ trong ảnh – đặt thẻ nằm phẳng cạnh quả (không chạm, không bị che), trên nền khác màu thẻ, chụp thẳng từ trên xuống.") : "Chọn vật chuẩn (thẻ ngân hàng hoặc ArUco) và đặt cạnh quả để đo."}</p>`}
      </div>

      <div class="sect" style="margin-top:12px"><h4><span>${icon("palette", "sm")} Đặc trưng ngoại quan</span><span class="small muted" style="font-weight:400">xử lý ảnh</span></h4>
        <div class="kv">
          <div><small>Màu sắc chủ đạo</small>${ap.color ? `<b>${ap.color_hex ? `<span class="swatch" style="background:${esc(ap.color_hex)}"></span>` : ""}${esc(ap.color)}</b>` : `<b class="na">Chưa có dữ liệu</b>`}</div>
          <div><small>Hình dạng</small>${ap.shape ? `<b>${esc(ap.shape)}</b>${ap.aspect_ratio ? `<span class="small muted">tỉ lệ dài/rộng ${num(ap.aspect_ratio, 2)}</span>` : ""}` : `<b class="na">Chưa có dữ liệu</b>`}</div>
          <div><small>Diện tích khuyết điểm</small>${ap.defect_percent == null ? `<b class="na">Chưa có dữ liệu</b><span class="small muted">mô hình chưa phân đoạn khuyết điểm</span>` : `<b>${num(ap.defect_percent, 1)}%</b>`}</div>
        </div>
        ${o.quality ? `<div style="margin-top:12px"><div class="small muted" style="margin-bottom:2px">Mô hình đánh giá chất lượng ngoại quan (khác với cấp thương mại):</div>${bars(o.quality.probs, QUALITY_VI)}</div>` : ""}
      </div>

      <div class="sect" style="margin-top:12px"><h4><span>${icon("award", "sm")} Giải thích phân cấp</span>${gradeBadge(g)}</h4>
        ${(o.grade_reasons || []).map((x) => `<div class="crit">${reasonIc(x.passed)}<div><b>${esc(x.criterion)}</b><span>${esc(x.detail)}</span></div></div>`).join("") || `<p class="muted">Chưa có dữ liệu.</p>`}
      </div>

      ${o.class_probs ? `<details class="sect" style="margin-top:12px"><summary style="cursor:pointer;font-weight:600;font-size:13.5px">Xác suất từng loại quả</summary>${bars(o.class_probs, FRUIT_VI)}</details>` : ""}
      ${(r.warnings || []).length ? `<div style="margin-top:12px;display:flex;flex-direction:column;gap:8px">${r.warnings.map((w) => alertBox("warn", esc(w))).join("")}</div>` : ""}

      <div class="filters" style="margin-top:16px">
        <button class="btn pri" id="saveBtn" ${saved ? "disabled" : ""}>${icon(saved ? "check" : "save", "sm")}${saved ? "Đã lưu" : "Lưu kết quả"}</button>
        <button class="btn" id="againBtn">${icon("refresh", "sm")}Phân tích ảnh khác</button>
        <button class="btn" id="csvBtn">${icon("download", "sm")}CSV</button>
        <button class="btn" id="jsonBtn">${icon("file", "sm")}JSON</button>
      </div>
      <p class="small muted" style="margin:10px 0 0">Mã: <span class="num">${esc(r.id)}</span> · ${dt(r.created_at)} · Phân cấp dựa trên ngoại quan quan sát được, không đánh giá an toàn thực phẩm, độ ngọt hay chất lượng bên trong.</p>`;

    view.querySelectorAll("[data-obj]").forEach((b) => (b.onclick = () => { selected = +b.dataset.obj; viewer.setResult(result, selected); renderResult(); }));
    $("#saveBtn").onclick = async () => {
      const b = $("#saveBtn"); b.disabled = true; b.innerHTML = `<span class="spin"></span>Đang lưu…`;
      try { await ctx.svc.save(result); saved = true; toast("Đã lưu kết quả vào lịch sử."); renderResult(); }
      catch (e) { b.disabled = false; b.innerHTML = `${icon("save", "sm")}Lưu kết quả`; toast("Không lưu được: " + e.message, "alert"); }
    };
    $("#againBtn").onclick = () => { clearImage(); window.scrollTo({ top: 0, behavior: "smooth" }); };
    $("#jsonBtn").onclick = () => download(`${result.id}.json`, JSON.stringify(result, null, 2), "application/json");
    $("#csvBtn").onclick = () => download(`${result.id}.csv`, csv(result.objects, [
      { label: "ma_phan_tich", get: () => result.id }, { label: "thoi_gian", get: () => result.created_at }, { label: "doi_tuong", get: (x) => x.id },
      { label: "loai_qua", get: (x) => x.fruit_type }, { label: "do_tin_cay", get: (x) => x.confidence }, { label: "cap_thuong_mai", get: (x) => x.grade ?? "chua_du_du_lieu" },
      { label: "chat_luong_mo_hinh", get: (x) => x.quality?.grade }, { label: "da_hieu_chuan", get: (x) => x.calibrated },
      { label: "chieu_dai_mm", get: (x) => x.measurement_mm?.length }, { label: "chieu_rong_mm", get: (x) => x.measurement_mm?.width },
      { label: "duong_kinh_mm", get: (x) => x.measurement_mm?.diameter }, { label: "lop_kich_co", get: (x) => x.size_class },
      { label: "mau_sac", get: (x) => x.appearance?.color }, { label: "hinh_dang", get: (x) => x.appearance?.shape },
      { label: "khuyet_diem_pct", get: (x) => x.appearance?.defect_percent }, { label: "thoi_gian_suy_luan_ms", get: () => result.inference_ms },
      { label: "demo", get: () => !!result.demo },
    ]), "text/csv;charset=utf-8");
  }

  return () => { stopCam(); viewer.destroy(); if (current?.url?.startsWith("blob:")) URL.revokeObjectURL(current.url); };
}

function refHint(v) {
  return v === "card" ? "Dùng mặt sau thẻ ngân hàng (không để lộ số thẻ) hoặc thẻ sinh viên cùng cỡ ID-1; đặt phẳng cạnh quả, không chạm quả."
       : v === "aruco" ? "In marker bằng src/make_aruco.py ở tỉ lệ 100%, đo lại cạnh bằng thước."
       : "Chỉ nhận diện loại quả và ngoại quan; phân cấp không xét kích thước.";
}
