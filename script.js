(() => {
  const menu = document.getElementById("menu");
  const nav = document.getElementById("nav");
  const year = document.getElementById("year");
  const form = document.getElementById("application");
  const status = document.getElementById("form-status");
  const submit = document.getElementById("submit");
  const photosInput = document.getElementById("photos");
  const preview = document.getElementById("photo-preview");

  const ALLOWED = ["image/jpeg", "image/png", "image/webp"];
  const MAX_EACH = 5 * 1024 * 1024;
  const MAX_TOTAL = 20 * 1024 * 1024;

  if (year) year.textContent = String(new Date().getFullYear());

  const VIEW_KEY = "mitl-view-mode";
  const root = document.documentElement;
  const viewButtons = document.querySelectorAll("[data-view-set]");
  const applyView = (mode) => {
    const next = mode === "mobile" || mode === "desktop" ? mode : "auto";
    root.setAttribute("data-view", next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch (_) {}
    viewButtons.forEach((btn) => {
      const active = btn.getAttribute("data-view-set") === next;
      btn.setAttribute("aria-pressed", String(active));
    });
  };
  let savedView = "auto";
  try {
    savedView = localStorage.getItem(VIEW_KEY) || "auto";
  } catch (_) {}
  applyView(savedView);
  viewButtons.forEach((btn) => {
    btn.addEventListener("click", () => applyView(btn.getAttribute("data-view-set")));
  });

  if (menu && nav) {
    menu.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      menu.setAttribute("aria-expanded", String(open));
    });
    nav.querySelectorAll("a").forEach((a) =>
      a.addEventListener("click", () => {
        nav.classList.remove("open");
        menu.setAttribute("aria-expanded", "false");
      })
    );
  }

  const setStatus = (message, kind) => {
    if (!status) return;
    status.textContent = message;