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

    nav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        nav.classList.remove("open");
        menu.setAttribute("aria-expanded", "false");
      });
    });
  }

  const animated = document.querySelectorAll("[data-animate]");
  animated.forEach((el) => el.classList.add("is-in"));

  if (photosInput && preview) {
    photosInput.addEventListener("change", () => {
      preview.innerHTML = "";
      const files = Array.from(photosInput.files || []).slice(0, 5);
      files.forEach((file) => {
        if (!ALLOWED.includes(file.type)) return;
        const card = document.createElement("div");
        card.className = "photo-thumb";
        const img = document.createElement("img");
        img.alt = file.name;
        img.src = URL.createObjectURL(file);
        img.onload = () => URL.revokeObjectURL(img.src);
        const label = document.createElement("span");
        label.textContent = `${Math.max(1, Math.round(file.size / 1024))} KB`;
        card.append(img, label);
        preview.append(card);
      });
    });
  }

  const setStatus = (msg, kind) => {
    if (!status) return;
    status.textContent = msg;
    status.className = `form-status${kind ? ` is-${kind}` : ""}`;
  };

  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      setStatus("", "");

      const files = Array.from((photosInput && photosInput.files) || []);
      if (files.length < 2 || files.length > 5) {
        setStatus("Please select between 2 and 5 photos (JPG, PNG, or WebP).", "error");
        return;
      }

      let total = 0;
      for (const f of files) {
        if (!ALLOWED.includes(f.type)) {
          setStatus(`"${f.name}" is not a JPG, PNG, or WebP image.`, "error");
          return;
        }
        if (f.size > MAX_EACH) {
          setStatus(`"${f.name}" exceeds the 5 MB per-photo limit.`, "error");
          return;
        }
        total += f.size;
      }

      if (total > MAX_TOTAL) {
        setStatus("Selected photos exceed the 20 MB total upload limit.", "error");
        return;
      }

      const data = new FormData(form);
      if (!data.get("cf-turnstile-response")) {
        setStatus("Please complete the verification check above before submitting.", "error");
        return;
      }

      if (submit) submit.disabled = true;
      setStatus("Uploading application securely...", "pending");

      try {
        const res = await fetch("/api/apply", { method: "POST", body: data });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          setStatus(body.error || "Submission failed. Please check your details and try again.", "error");
          if (window.turnstile) window.turnstile.reset();
        } else {
          form.reset();
          if (preview) preview.innerHTML = "";
          if (window.turnstile) window.turnstile.reset();
          setStatus("Application received. We review submissions privately and will reach out if there is a fit.", "success");
        }
      } catch (_) {
        setStatus("Network error while submitting. Please check your connection and try again.", "error");
      } finally {
        if (submit) submit.disabled = false;
      }
    });
  }
})();