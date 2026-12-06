# Models in the Loop — website

Static site + Cloudflare Pages Function application intake for [modelsintheloop.com](https://modelsintheloop.com).

## Architecture

- `index.html`, `styles.css`, `script.js` — public site
- `functions/api/apply.js` — Cloudflare Pages Function (`POST /api/apply`)
- `Assets/` — brand and concept imagery (capital **A**; paths are case-sensitive on Cloudflare)
- `privacy.html` — privacy policy draft

## Cloudflare Pages settings

- Framework preset: **None**
- Build command: *(empty)*
- Build output directory: `/`
- Production branch: **`main`**

Dashboard: [modelsintheloop.com on Cloudflare](https://dash.cloudflare.com/b0db70b04cda619e8134dbed0d0a21d3/modelsintheloop.com)

## Required: R2 binding (applications will fail without this)

1. Cloudflare dashboard → **R2** → Create bucket (e.g. `mitl-applications`), keep it **private**.
2. Open the **Pages** project for this site → **Settings** → **Bindings**.
3. Add an **R2 bucket** binding:
   - Variable name: exactly `APPLICATIONS_BUCKET`
   - Bucket: the private bucket above
4. **Redeploy** production (Bindings apply on the next deploy).

Without the binding, `POST /api/apply` returns JSON **503** with a clear message (never a fake success).

## Optional: email alerts via Resend

In Pages → Settings → Environment variables (Production), set secrets:

- `RESEND_API_KEY`
- `FROM_EMAIL` — verified Resend sender (e.g. `applications@modelsintheloop.com`)
- `NOTIFY_EMAIL` — where alerts go (Proton Mail is fine)

Alerts do **not** include photos. If mail fails, the application is still stored in R2.

## Verify after deploy

```bash
# Expect JSON (not HTML). With R2 bound + valid multipart → 201.
# With no R2 binding → 503 JSON.
curl -sI -X POST https://modelsintheloop.com/api/apply
```

Then submit 2–5 non-sensitive sample photos from the live form, confirm objects under `applications/YYYY-MM-DD/<uuid>/` in R2, and delete the test prefix.

## Recommended hardening

- WAF rate limit on `/api/apply`
- Cloudflare Turnstile (server verify in the function) before advertising widely
- Periodic R2 review so no application is missed if email is off

## Do not commit

Applicant data, photos, API keys, or private mailbox addresses.
