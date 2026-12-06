#!/usr/bin/env bash
# Smoke-check POST /api/apply after Cloudflare deploy + R2 binding.
set -euo pipefail
HOST="${1:-https://modelsintheloop.com}"

echo "== GET / (expect 200) =="
curl -sI "$HOST/" | head -5

echo
echo "== POST /api/apply empty (expect JSON 4xx/503, not HTML 405) =="
RESP=$(curl -sS -w "\nHTTP:%{http_code}\nCT:%{content_type}\n" -X POST "$HOST/api/apply" \
  -H "Accept: application/json" || true)
echo "$RESP" | tail -20

if echo "$RESP" | grep -qi '<!doctype html>'; then
  echo "FAIL: API still returning HTML (Pages Function not live on this branch)."
  exit 1
fi
if echo "$RESP" | grep -q 'HTTP:405'; then
  echo "FAIL: Still 405 — function missing from production deploy."
  exit 1
fi
echo "OK: endpoint responding as an API (check R2 binding if 503)."
