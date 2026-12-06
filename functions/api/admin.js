// functions/admin.js — Protected R2 Applicant Viewer at /admin

function unauthorizedResponse() {
  return new Response("Unauthorized", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="MITL Admin", charset="UTF-8"',
      "Cache-Control": "no-store",
    },
  });
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function checkBasicAuth(request, expectedPassword) {
  if (!expectedPassword) return false;
  const auth = request.headers.get("Authorization") || "";
  if (!auth.startsWith("Basic ")) return false;
  try {
    const decoded = atob(auth.slice(6));
    const idx = decoded.indexOf(":");
    if (idx === -1) return false;
    return decoded.slice(idx + 1) === expectedPassword;
  } catch {
    return false;
  }
}

export async function onRequestPost({ request, env }) {
  if (!checkBasicAuth(request, env.ADMIN_PASSWORD)) {
    return unauthorizedResponse();
  }
  const bucket = env.APPLICATIONS_BUCKET;
  if (!bucket) return new Response("APPLICATIONS_BUCKET not bound.", { status: 503 });

  const form = await request.formData();
  const action = form.get("action");
  const prefix = String(form.get("prefix") || "");

  if (action === "delete" && /^applications\/\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36}$/i.test(prefix)) {
    const listed = await bucket.list({ prefix: `${prefix}/` });
    const keys = listed.objects.map((o) => o.key);
    if (keys.length) await bucket.delete(keys);
  }

  return Response.redirect(new URL("/admin", request.url).toString(), 303);
}

export async function onRequestGet({ request, env }) {
  if (!checkBasicAuth(request, env.ADMIN_PASSWORD)) {
    return unauthorizedResponse();
  }

  const bucket = env.APPLICATIONS_BUCKET;
  if (!bucket) {
    return new Response("APPLICATIONS_BUCKET not bound.", { status: 503 });
  }

  const url = new URL(request.url);
  const photoKey = url.searchParams.get("photo");

  if (photoKey) {
    if (!photoKey.startsWith("applications/") || photoKey.includes("..")) {
      return new Response("Invalid key", { status: 400 });
    }
    const obj = await bucket.get(photoKey);
    if (!obj) return new Response("Not found", { status: 404 });

    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set("Cache-Control", "private, max-age=300");
    return new Response(obj.body, { headers });
  }

  const listed = await bucket.list({ prefix: "applications/", limit: 1000 });
  const appFolders = new Map();

  for (const obj of listed.objects) {
    const parts = obj.key.split("/");
    if (parts.length < 4) continue;
    const folder = parts.slice(0, 3).join("/");
    if (!appFolders.has(folder)) {
      appFolders.set(folder, {
        folder,
        date: parts[1],
        id: parts[2],
        jsonKey: null,
        photos: [],
        uploaded: obj.uploaded,
      });
    }
    const entry = appFolders.get(folder);
    if (parts[3] === "application.json") {
      entry.jsonKey = obj.key;
      entry.uploaded = obj.uploaded;
    } else if (/\.(jpe?g|png|webp)$/i.test(parts[3])) {
      entry.photos.push(obj.key);
    }
  }

  const sorted = Array.from(appFolders.values())
    .sort((a, b) => new Date(b.uploaded) - new Date(a.uploaded))
    .slice(0, 50);

  const records = await Promise.all(
    sorted.map(async (item) => {
      let data = {};
      if (item.jsonKey) {
        const jsonObj = await bucket.get(item.jsonKey);
        if (jsonObj) {
          try {
            data = await jsonObj.json();
          } catch {}
        }
      }
      return { ...item, data };
    })
  );

  const cardsHtml = records.length
    ? records
        .map(({ folder, id, date, photos, data }) => {
          const applicantName = data.name || data.fullName || "Unnamed Applicant";
          const thumbs = photos
            .sort()
            .map(
              (p) =>
                `<a href="/admin?photo=${encodeURIComponent(p)}" target="_blank" rel="noopener">
                  <img src="/admin?photo=${encodeURIComponent(p)}" loading="lazy" alt="Applicant photo" />
                </a>`
            )
            .join("");

          return `
            <article class="card">
              <div class="card-head">
                <div>
                  <h2>${escapeHtml(applicantName)}</h2>
                  <p class="meta">${escapeHtml(date)} &bull; ID: <code>${escapeHtml(id)}</code></p>
                </div>
                <div class="head-actions">
                  <span class="badge">${escapeHtml(data.age ? `${data.age} yrs` : "18+")}</span>
                  <form method="POST" onsubmit="return confirm('Delete this application and its photos permanently?')">
                    <input type="hidden" name="action" value="delete" />
                    <input type="hidden" name="prefix" value="${escapeHtml(folder)}" />
                    <button type="submit" class="del-btn" title="Delete submission">Delete</button>
                  </form>
                </div>
              </div>
              <dl class="grid">
                <div><dt>City</dt><dd>${escapeHtml(data.city || "—")}</dd></div>
                <div><dt>Email</dt><dd><a href="mailto:${escapeHtml(data.email || "")}">${escapeHtml(data.email || "—")}</a></dd></div>
                <div><dt>Phone</dt><dd><a href="tel:${escapeHtml(data.phone || "")}">${escapeHtml(data.phone || "—")}</a></dd></div>
                <div><dt>Social / Portfolio</dt><dd>${escapeHtml(data.social || "—")}</dd></div>
              </dl>
              ${data.about ? `<p class="notes">${escapeHtml(data.about)}</p>` : ""}
              <div class="photos">${thumbs || "<span class='meta'>No photos found</span>"}</div>
            </article>`;
        })
        .join("")
    : `<p class="empty">No applications stored in R2 yet.</p>`;

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>MITL — Applications</title>
  <style>
    body { margin: 0; padding: 1.25rem; background: #0b0b0b; color: #f3f1ed; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    header { max-width: 820px; margin: 0 auto 1.5rem; display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #26262b; padding-bottom: 0.75rem; }
    h1 { font-size: 1.15rem; margin: 0; letter-spacing: 0.06em; text-transform: uppercase; }
    .count { color: #9c9890; font-size: 0.85rem; }
    main { max-width: 820px; margin: 0 auto; display: grid; gap: 1rem; }
    .card { background: #141417; border: 1px solid #28282f; border-radius: 10px; padding: 1rem; }
    .card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; margin-bottom: 0.75rem; }
    .head-actions { display: flex; align-items: center; gap: 0.5rem; }
    h2 { margin: 0; font-size: 1.1rem; }
    .meta { margin: 0.2rem 0 0; color: #9c9890; font-size: 0.78rem; word-break: break-all; }
    .badge { background: #26252b; color: #e5dccb; padding: 0.25rem 0.6rem; border-radius: 999px; font-size: 0.8rem; white-space: nowrap; }
    .del-btn { background: transparent; border: 1px solid #4a2626; color: #e08b8b; border-radius: 6px; padding: 0.22rem 0.55rem; font-size: 0.75rem; cursor: pointer; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 0.65rem; margin: 0 0 0.75rem; }
    dt { font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.05em; color: #8c8880; }
    dd { margin: 0.15rem 0 0; font-size: 0.92rem; word-break: break-word; }
    a { color: #d8c39e; text-decoration: none; }
    .notes { background: #0f0f12; border-left: 2px solid #524b3e; padding: 0.6rem 0.75rem; font-size: 0.88rem; color: #d6d3cd; margin: 0 0 0.75rem; white-space: pre-wrap; }
    .photos { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 0.5rem; }
    .photos img { width: 100%; height: 145px; object-fit: cover; border-radius: 6px; border: 1px solid #2b2b33; display: block; }
    .empty { color: #9c9890; text-align: center; padding: 3rem 1rem; }
  </style>
</head>
<body>
  <header>
    <h1>Models in the Loop — Inbox</h1>
    <span class="count">${records.length} shown</span>
  </header>
  <main>${cardsHtml}</main>
</body>
</html>`;

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}