// Cloudflare Pages Function. Required binding: APPLICATIONS_BUCKET (private R2 bucket).
// Required secret for Turnstile: TURNSTILE_SECRET_KEY.
// Optional secrets: RESEND_API_KEY, NOTIFY_EMAIL, FROM_EMAIL. Set all three to enable alerts.
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

const clean = (v, max = 2000) => String(v || '').trim().slice(0, max);

async function verifyTurnstile(request, form, env) {
  if (!env.TURNSTILE_SECRET_KEY) {
    return { ok: false, status: 503, error: 'Verification service is not configured.' };
  }

  const origin = request.headers.get('origin') || '';
  const allowedOrigins = [
    'https://modelsintheloop.com',
    'https://www.modelsintheloop.com',
  ];
  const isPreview = /^https:\/\/[a-z0-9-]+\.models-in-the-loop\.pages\.dev$/.test(origin);
  if (origin && !allowedOrigins.includes(origin) && !isPreview) {
    return { ok: false, status: 403, error: 'Invalid request origin.' };
  }

  const token = form.get('cf-turnstile-response');
  if (!token || typeof token !== 'string') {
    return { ok: false, status: 400, error: 'Please complete the human verification check.' };
  }

  const body = new URLSearchParams();
  body.append('secret', env.TURNSTILE_SECRET_KEY);
  body.append('response', token);
  const ip = request.headers.get('cf-connecting-ip');
  if (ip) body.append('remoteip', ip);

  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body,
    });
    const outcome = await res.json();
    if (!outcome.success) {
      return { ok: false, status: 403, error: 'Verification failed. Please refresh and try again.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, status: 502, error: 'Unable to verify submission. Please try again.' };
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.APPLICATIONS_BUCKET) {
    return json({ error: 'Applications are not yet configured. Please contact collab@modelsintheloop.com.' }, 503);
  }

  const length = Number(request.headers.get('content-length') || 0);
  if (length > 23 * 1024 * 1024) {
    return json({ error: 'Upload exceeds the size limit.' }, 413);
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: 'Invalid application data.' }, 400);
  }

  const check = await verifyTurnstile(request, form, env);
  if (!check.ok) {
    return json({ error: check.error }, check.status);
  }

  const name = clean(form.get('fullName'), 120);
  const email = clean(form.get('email'), 254);
  const phone = clean(form.get('phone'), 40);
  const city = clean(form.get('city'), 120);
  const age = Number(form.get('age'));
  const social = clean(form.get('social'), 250);
  const about = clean(form.get('about'));

  if (
    !name ||
    !email ||
    !phone ||
    !city ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !Number.isInteger(age) ||
    age < 18 ||
    age > 100 ||
    form.get('ageConsent') !== 'on' ||
    form.get('privacyConsent') !== 'on'
  ) {
    return json({ error: 'Please complete the required fields and consents. Applicants must be 18 or older.' }, 400);
  }

  const photos = form.getAll('photos').filter((f) => f instanceof File);
  if (photos.length < 2 || photos.length > 5) {
    return json({ error: 'Please upload 2–5 photos.' }, 400);
  }

  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (
    photos.some((f) => !allowed.includes(f.type) || f.size > 5 * 1024 * 1024 || f.size === 0) ||
    photos.reduce((s, f) => s + f.size, 0) > 20 * 1024 * 1024
  ) {
    return json({ error: 'Unsupported photo type or size.' }, 400);
  }

  // Check file magic bytes, not just browser-supplied MIME types.
  for (const f of photos) {
    const b = new Uint8Array(await f.slice(0, 12).arrayBuffer());
    const ok =
      f.type === 'image/jpeg'
        ? b[0] === 255 && b[1] === 216 && b[2] === 255
        : f.type === 'image/png'
          ? b.slice(0, 8).join(',') === '137,80,78,71,13,10,26,10'
          : String.fromCharCode(...b.slice(0, 4)) === 'RIFF' &&
            String.fromCharCode(...b.slice(8, 12)) === 'WEBP';
    if (!ok) {
      return json({ error: 'A photo does not match its file type.' }, 400);
    }