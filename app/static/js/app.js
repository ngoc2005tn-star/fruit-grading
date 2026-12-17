// FruitGrade AI – khung ứng dụng: router (History API), sidebar, header, giao diện sáng/tối, kết nối backend.
import { icon, LOGO } from "./icons.js";
import { $, esc, settings } from "./util.js";
import { connect } from "./services/api.js";
import { alertBox, errorState } from "./components/ui.js";

const PAGES = {
  "/": { mod: "home", title: "Trang chủ", public: true },
  "/dashboard": { mod: "dashboard", title: "Tổng quan", ic: "dashboard", group: "Điều hành" },
  "/analysis": { mod: "analysis", title: "Phân tích trái cây", ic: "scan", group: "Điều hành" },
  "/grading": { mod: "grading", title: "Phân cấp thương mại", ic: "award", group: "Điều hành" },
  "/history": { mod: "history", title: "Lịch sử phân loại", ic: "history", group: "Dữ liệu" },
  "/reports": { mod: "reports", title: "Thống kê & báo cáo", ic: "chart", group: "Dữ liệu" },
  "/models": { mod: "models", title: "Đánh giá mô hình AI", ic: "cpu", group: "Hệ thống" },
  "/settings": { mod: "settings", title: "Cài đặt", ic: "settings", group: "Hệ thống" },
};

const ctx = { svc: null, health: null, reason: null, config: null, navigate };
let cleanup = null;

// ---------------------------------------------------------------- giao diện sáng/tối
export function applyTheme(t) { document.documentElement.dataset.theme = t === "dark" ? "dark" : ""; if (t !== "dark") delete document.documentElement.dataset.theme; }
function toggleTheme() { const t = settings.get().theme === "dark" ? "light" : "dark"; settings.set({ theme: t }); applyTheme(t); syncThemeBtn(); }
function syncThemeBtn() {
  const b = $("#themeBtn"); if (!b) return;
  const dark = settings.get().theme === "dark";
  b.innerHTML = icon(dark ? "sun" : "moon"); b.setAttribute("aria-label", dark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"); b.title = b.getAttribute("aria-label");
}

// ---------------------------------------------------------------- khung có sidebar
function shellHtml() {
  const groups = {};
  Object.entries(PAGES).filter(([, p]) => !p.public).forEach(([path, p]) => (groups[p.group] ||= []).push([path, p]));
  const nav = Object.entries(groups).map(([g, items]) => `<div class="nav-sec">${g}</div>` + items.map(([path, p]) =>
    `<a class="nav-a" href="${path}" data-link title="${p.title}">${icon(p.ic)}<span class="nav-label">${p.title}</span></a>`).join("")).join("");
  return `<div class="shell ${settings.get().sidebarCollapsed ? "collapsed" : ""}" id="shell">
    <aside class="sidebar" aria-label="Điều hướng chính">
      <a class="brand" href="/" data-link aria-label="FruitGrade AI – Trang chủ">${LOGO}<span class="brand-text"><b>FruitGrade AI</b><small>Phân loại trái cây thông minh</small></span></a>
      <nav>${nav}</nav>
      <div class="foot"><div class="status" id="connStatus"><span class="dot"></span><span class="foot-text">Đang kết nối…</span></div></div>
    </aside>
    <div class="scrim" id="scrim" hidden></div>
    <div class="main">
      <header class="topbar">
        <button class="btn ghost icon menu-btn" id="menuBtn" aria-label="Mở menu">${icon("menu")}</button>
        <button class="btn ghost icon collapse-btn" id="collapseBtn" aria-label="Thu gọn / mở rộng thanh bên" title="Thu gọn / mở rộng thanh bên">${icon("panel")}</button>
        <nav class="crumbs" aria-label="Breadcrumb" id="crumbs"></nav>
        <div class="sp"></div>
        <span id="demoPill"></span>
        <button class="btn ghost icon" id="themeBtn"></button>
        <div style="position:relative">
          <button class="btn ghost icon" id="setBtn" aria-haspopup="menu" aria-expanded="false" aria-label="Menu cài đặt" title="Menu cài đặt">${icon("settings")}</button>
          <div class="menu" id="setMenu" role="menu" hidden>
            <a href="/settings" data-link role="menuitem">${icon("settings", "sm")}Cài đặt hệ thống</a>
            <a href="/models" data-link role="menuitem">${icon("cpu", "sm")}Mô hình đang dùng</a>
            <button role="menuitem" id="reconnect">${icon("refresh", "sm")}Kết nối lại máy chủ</button>
            <a href="/" data-link role="menuitem">${icon("home", "sm")}Về trang giới thiệu</a>
          </div>
        </div>
      </header>
      <div id="banner"></div>
      <main class="content" id="view" tabindex="-1"></main>
    </div>
  </div>`;
}
function bindShell() {
  const shell = $("#shell");
  $("#collapseBtn").onclick = () => { const c = !shell.classList.contains("collapsed"); shell.classList.toggle("collapsed", c); settings.set({ sidebarCollapsed: c }); };
  const closeMobile = () => { shell.classList.remove("mobile-open"); $("#scrim").hidden = true; };
  $("#menuBtn").onclick = () => { shell.classList.add("mobile-open"); $("#scrim").hidden = false; };
  $("#scrim").onclick = closeMobile;
  shell.querySelector(".sidebar").addEventListener("click", (e) => { if (e.target.closest("a")) closeMobile(); });
  $("#themeBtn").onclick = toggleTheme; syncThemeBtn();
  const menu = $("#setMenu"), btn = $("#setBtn");
  btn.onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute("aria-expanded", String(!menu.hidden)); };
  document.addEventListener("click", () => { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); });
  menu.addEventListener("keydown", (e) => { if (e.key === "Escape") { menu.hidden = true; btn.focus(); } });
  $("#reconnect").onclick = async () => { await init(true); render(); };
}
function syncStatus() {
  const s = $("#connStatus"); if (!s) return;
  const demo = ctx.svc?.demo;
  s.innerHTML = `<span class="dot ${demo ? "warn" : "ok"}"></span><span class="foot-text">${demo ? "Chế độ demo – chưa kết nối mô hình" : "Đã kết nối mô hình AI"}</span>`;
  $("#demoPill").innerHTML = demo ? `<span class="pill demo" title="${esc(ctx.reason || "")}">DEMO</span>` : "";
  $("#banner").innerHTML = demo ? `<div style="padding:12px 28px 0;max-width:1480px;margin:0 auto">${alertBox("warn",
    `<b>Chế độ demo:</b> chưa kết nối được backend AI (${esc(ctx.reason || "")}). Chỉ ảnh mẫu có kết quả minh họa; ảnh tự tải lên chỉ được xem trước. <a href="/settings" data-link>Cấu hình kết nối</a>`)}</div>` : "";
}

// ---------------------------------------------------------------- router
export function navigate(path, replace = false) {
  if (location.pathname + location.search + location.hash !== path) history[replace ? "replaceState" : "pushState"]({}, "", path);
  render();
}
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-link]");
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || a.target === "_blank") return;
  e.preventDefault(); navigate(a.getAttribute("href"));
});
window.addEventListener("popstate", render);

async function render() {
  const path = PAGES[location.pathname] ? location.pathname : "/";
  const page = PAGES[path];
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  const app = $("#app");
  let view;
  if (page.public) {
    app.innerHTML = `<div id="view"></div>`; view = $("#view");
  } else {
    if (!$("#shell")) { app.innerHTML = shellHtml(); bindShell(); }
    syncStatus(); view = $("#view");
    document.querySelectorAll(".nav-a").forEach((a) => (a.getAttribute("href") === path ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
    $("#crumbs").innerHTML = `<a href="/" data-link>FruitGrade AI</a>${icon("chevronRight", "sm")}<b>${page.title}</b>`;
    view.style.animation = "none"; void view.offsetWidth; view.style.animation = "";
  }
  document.title = `${page.title} – FruitGrade AI`;
  try {
    const mod = await import(`./pages/${page.mod}.js`);
    view.innerHTML = "";
    cleanup = (await mod.default(view, ctx)) || null;
  } catch (e) {
    console.error(e);
    view.innerHTML = errorState({ title: "Không tải được trang", text: e.message });
  }
  if (!page.public) { window.scrollTo(0, 0); }
}

async function init(force = false) {
  if (ctx.svc && !force) return;
  Object.assign(ctx, await connect());
  try { ctx.config = await ctx.svc.config(); } catch { ctx.config = null; }
}
window.addEventListener("settings", () => { applyTheme(settings.get().theme); syncThemeBtn(); });
ctx.reconnect = async () => { await init(true); syncStatus(); };

(async () => { applyTheme(settings.get().theme); await init(); render(); })();
