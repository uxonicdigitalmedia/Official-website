#!/usr/bin/env bash
# One-time setup of the staging Supabase project for UXONIC Books.
# Run from the repo root:  bash scripts/setup-staging.sh
# You will be asked to log in to Supabase (browser) and for the DATABASE PASSWORD you chose
# when creating the project. Nothing secret is written to this repo.
set -euo pipefail

REF="qqdlskquaxoyktmgvooh"
CLI="npx --yes supabase@2.122.0"
cd "$(dirname "$0")/.."

echo "▶ 1/5  Supabase login (opens your browser if needed)"
$CLI projects list >/dev/null 2>&1 || $CLI login

echo "▶ 2/5  Linking this folder to project $REF (enter the database password when asked)"
$CLI link --project-ref "$REF"

echo "▶ 3/5  Creating the database (all migrations in supabase/migrations)"
$CLI db push

echo "▶ 4/5  Deploying Edge Functions"
$CLI functions deploy --use-api --project-ref "$REF"

echo "▶ 5/5  Setting function secrets"
CRON_SECRET="$(openssl rand -hex 32)"
read -r -s -p "Resend API key (press Enter to skip — emails will fall back to copyable links): " RESEND_API_KEY; echo
ARGS=(APP_URL=http://localhost:5173 ALLOWED_ORIGINS=http://localhost:5173 CRON_SECRET="$CRON_SECRET")
if [ -n "$RESEND_API_KEY" ]; then ARGS+=(RESEND_API_KEY="$RESEND_API_KEY"); fi
$CLI secrets set --project-ref "$REF" "${ARGS[@]}"

cat <<MSG

✅ Database, functions and secrets are set up.

Save this in your password manager (the schedulers need it):
  CRON_SECRET=$CRON_SECRET

Last step in the Supabase dashboard → Authentication → URL Configuration:
  Site URL:       http://localhost:5173
  Redirect URLs:  http://localhost:5173/auth/callback

Then start the app:  npm run dev   →  http://localhost:5173
MSG
