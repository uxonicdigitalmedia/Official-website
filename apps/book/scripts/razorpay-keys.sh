#!/usr/bin/env bash
# Sends the Razorpay keys kept in the website's .env.local to UXONIC Books (Supabase Edge
# Function secrets), where online payments run. Run again after changing the keys
# (for example test → live).
#
#   In ../website/.env.local:
#     RAZORPAY_KEY_ID=rzp_test_…   (or rzp_live_…)
#     RAZORPAY_KEY_SECRET=…
#     RAZORPAY_WEBHOOK_SECRET=…
#
#   Then, from this repo:  bash scripts/razorpay-keys.sh
# Nothing secret is printed or written to this repo.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE="${WEBSITE_ENV:-../website/.env.local}"
[ -f "$ENV_FILE" ] || { echo "✗ $ENV_FILE not found"; exit 1; }
get() { grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//" || true; }

KEY_ID="$(get RAZORPAY_KEY_ID)"
KEY_SECRET="$(get RAZORPAY_KEY_SECRET)"
WEBHOOK_SECRET="$(get RAZORPAY_WEBHOOK_SECRET)"
missing=()
[ -n "$KEY_ID" ] || missing+=(RAZORPAY_KEY_ID)
[ -n "$KEY_SECRET" ] || missing+=(RAZORPAY_KEY_SECRET)
[ -n "$WEBHOOK_SECRET" ] || missing+=(RAZORPAY_WEBHOOK_SECRET)
if [ ${#missing[@]} -gt 0 ]; then echo "✗ Add to $ENV_FILE: ${missing[*]}"; exit 1; fi
case "$KEY_ID" in
  rzp_test_*) MODE="TEST (no real money)";;
  rzp_live_*) MODE="LIVE (real payments)";;
  *) echo "✗ RAZORPAY_KEY_ID should start with rzp_test_ or rzp_live_"; exit 1;;
esac

TMP="$(mktemp -d)"; trap 'rm -rf -- "$TMP"' EXIT
umask 077
printf 'RAZORPAY_KEY_ID=%s\nRAZORPAY_KEY_SECRET=%s\nRAZORPAY_WEBHOOK_SECRET=%s\n' "$KEY_ID" "$KEY_SECRET" "$WEBHOOK_SECRET" > "$TMP/razorpay.env"

echo "▶ Sending Razorpay keys to UXONIC Books — mode: $MODE"
npx supabase secrets set --env-file "$TMP/razorpay.env" --yes >/dev/null
echo "✅ Done. Online payments are on: books.uxonicdigital.com → Settings → Subscription → Pay."
