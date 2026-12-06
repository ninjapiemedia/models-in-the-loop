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
    status.classList.remove("is-error", "is-success", "is-pending");
    if (kind) status.classList.add(`is-${kind}`);
  };

  const validatePhotos = (photos) => {
    if (photos.length < 2 || photos.length > 5) {
      return "Please select between 2 and 5 photos.";
    }
    if (
      photos.some((f) => !ALLOWED.includes(f.type) || f.size > MAX_EACH) ||
      photos.reduce((n, f) => n + f.size, 0) > MAX_TOTAL
    ) {
      return "Photos must be JPG, PNG, or WebP, under 5 MB each and 20 MB total.";
    }
    return "";
  };

  const renderPreviews = (files) => {
    if (!preview) return;
    preview.replaceChildren();
    [...files].slice(0, 5).forEach((file, i) => {
      const thumb = document.createElement("div");
      thumb.className = "photo-thumb";
      const img = document.createElement("img");
      img.alt = `Selected photo ${i + 1}`;
      img.src = URL.createObjectURL(file);
      img.onload = () => URL.revokeObjectURL(img.src);
      const label = document.createElement("span");
      const mb = file.size / 1024 / 1024;
      label.textContent = mb >= 0.1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`;
      thumb.append(img, label);
      preview.append(thumb);
    });
  };

  if (photosInput) {
    photosInput.addEventListener("change", () => {
      const files = [...photosInput.files];
      renderPreviews(files);
      const err = files.length ? validatePhotos(files) : "";
      if (err) setStatus(err, "error");
      else if (files.length) setStatus(`${files.length} photo${files.length === 1 ? "" : "s"} ready.`, "pending");
      else setStatus("", null);
    });
  }

  if (form && submit) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const photos = [...form.elements.photos.files];
      const photoError = validatePhotos(photos);
      if (photoError) {
        setStatus(photoError, "error");
        return;
      }

      if (!form.reportValidity()) {
        setStatus("Please complete the required fields and consents.", "error");
        return;
      }

      submit.disabled = true;
      setStatus("Submitting your application…", "pending");

      try {
        const response = await fetch("/api/apply", {
          method: "POST",
          body: new FormData(form),
        });

        let result = {};
        const contentType = response.headers.get("content-type") || "";
        if (contentType.includes("application/json")) {
          result = await response.json();
        } else {
          throw new Error(
            response.status === 405
              ? "Applications are temporarily unavailable. Please email collab@modelsintheloop.com."
              : "Unable to submit right now."
          );
        }

        if (!response.ok) {
          throw new Error(result.error || "Unable to submit.");
        }

        setStatus(
          "Application received. Thank you! We will reach out if there is a fit.",
          "success"
        );
        form.reset();
        if (preview) preview.replaceChildren();
      } catch (err) {
        const message =
          err && err.message
            ? err.message
            : "Unable to submit.";
        setStatus(`${message} You can also contact collab@modelsintheloop.com.`, "error");
      } finally {
        submit.disabled = false;
      }
    });
  }

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const animated = document.querySelectorAll("[data-animate]");
  if (reduceMotion) {
    animated.forEach((el) => el.classList.add("is-in"));
  } else if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.16, rootMargin: "0px 0px -8% 0px" }
    );
    animated.forEach((el) => {
      if (el.getAttribute("data-animate") === "nav" || el.getAttribute("data-animate") === "hero") {
        requestAnimationFrame(() => el.classList.add("is-in"));
      } else {
        io.observe(el);
      }
    });
  } else {
    animated.forEach((el) => el.classList.add("is-in"));
  }
})();
