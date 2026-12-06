const MAX_FILES = 5;
const MIN_FILES = 2;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;

const ALLOWED_TYPES = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"]
]);

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    if (!env.APPLICATIONS_BUCKET) {
      return json({ error: "Storage binding is not configured." }, 500);
    }

    const form = await request.formData();

    const fullName = cleanText(form.get("fullName"), 120);
    const email = cleanText(form.get("email"), 254).toLowerCase();
    const phone = cleanText(form.get("phone"), 40);
    const city = cleanText(form.get("city"), 120);
    const ageRaw = cleanText(form.get("age"), 8);
    const social = cleanText(form.get("social"), 250);
    const about = cleanText(form.get("about"), 2000);
    const ageConsent = form.get("ageConsent") === "on";
    const privacyConsent = form.get("privacyConsent") === "on";
    const turnstileToken = cleanText(form.get("cf-turnstile-response"), 2048);

    if (!fullName || !email || !phone || !city || !ageRaw) {
      return json({ error: "Please complete all required fields." }, 400);
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: "Please enter a valid email address." }, 400);
    }

    const age = Number.parseInt(ageRaw, 10);
    if (!Number.isFinite(age) || age < 18 || age > 100) {
      return json({ error: "Applicants must be at least 18 years old." }, 400);
    }

    if (!ageConsent || !privacyConsent) {
      return json({ error: "Please confirm both required consent checkboxes." }, 400);
    }

    if (env.TURNSTILE_SECRET) {
      if (!turnstileToken) {
        return json({ error: "Please complete the verification check." }, 400);
      }

      const verifyRes = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret: env.TURNSTILE_SECRET,
          response: turnstileToken,
          remoteip: request.headers.get("CF-Connecting-IP") || ""
        })
      });

      const verifyData = await verifyRes.json();
      if (!verifyData.success) {
        return json({ error: "Verification failed. Please refresh and try again." }, 400);
      }
    }

    const rawFiles = form.getAll("photos").filter((f) => f && typeof f === "object" && f.size > 0);
    if (rawFiles.length < MIN_FILES || rawFiles.length > MAX_FILES) {
      return json({ error: `Please upload between ${MIN_FILES} and ${MAX_FILES} photos.` }, 400);
    }

    let totalBytes = 0;
    for (const file of rawFiles) {
      if (!ALLOWED_TYPES.has(file.type)) {
        return json({ error: "Only JPG, PNG, and WebP images are allowed." }, 400);
      }
      if (file.size > MAX_FILE_BYTES) {
        return json({ error: `"${file.name}" exceeds the 5 MB limit per photo.` }, 400);
      }
      totalBytes += file.size;
    }

    if (totalBytes > MAX_TOTAL_BYTES) {
      return json({ error: "Total upload size exceeds 20 MB." }, 400);
    }

    const submittedAt = new Date().toISOString();
    const id = `${submittedAt.slice(0, 10)}_${crypto.randomUUID()}`;
    const prefix = `applications/${id}`;
    const storedPhotos = [];

    for (let i = 0; i < rawFiles.length; i += 1) {
      const file = rawFiles[i];
      const ext = ALLOWED_TYPES.get(file.type);
      const key = `${prefix}/photo-${i + 1}.${ext}`;
      const buffer = await file.arrayBuffer();

      await env.APPLICATIONS_BUCKET.put(key, buffer, {
        httpMetadata: {
          contentType: file.type
        },
        customMetadata: {
          originalName: sanitizeFilename(file.name)
        }
      });

      storedPhotos.push({
        key,
        originalName: sanitizeFilename(file.name),
        type: file.type,
        size: file.size
      });
    }

    const record = {
      id,
      submittedAt,
      status: "new",
      applicant: {
        fullName,
        email,
        phone,
        city,
        age,
        social
      },
      about,
      consents: {
        age18PlusConfirmed: true,
        privacyPolicyAccepted: true,
        aiOrLikenessLicenseGranted: false
      },
      photos: storedPhotos
    };

    await env.APPLICATIONS_BUCKET.put(`${prefix}/application.json`, JSON.stringify(record, null, 2), {
      httpMetadata: {
        contentType: "application/json; charset=utf-8"
      }
    });

    return json({ ok: true, id }, 200);
  } catch (err) {
    return json({ error: "Could not process your application right now. Please try again." }, 500);
  }
}

function cleanText(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

function sanitizeFilename(name) {
  return String(name || "photo")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 100);
}

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}