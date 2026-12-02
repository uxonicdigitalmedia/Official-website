#!/usr/bin/env bash
# Turns on the automatic jobs for UXONIC Books (run once per Supabase project):
#   • task & follow-up reminders   every 5 minutes
#   • billing: overdue invoices + payment reminder emails   daily 09:00 IST
#   • trial / renewal reminder emails   daily 09:30 IST
# and the emails they send (Resend), plus support emails to info@uxonicdigital.com.
#
# Run from the repo root:  bash scripts/setup-jobs.sh
# Reads RESEND_API_KEY and RESEND_FROM from the website's .env.local (or asks).
# Nothing secret is printed or written to this repo.
set -euo pipefail
cd "$(dirname "$0")/.."

CLI="npx supabase"
REF="qqdlskquaxoyktmgvooh"
WEBSITE_ENV="${WEBSITE_ENV:-../website/.env.local}"

get() { [ -f "$WEBSITE_ENV" ] && grep -E "^$1=" "$WEBSITE_ENV" | tail -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//" || true; }
RESEND_API_KEY="$(get RESEND_API_KEY)"
EMAIL_FROM="$(get RESEND_FROM)"
if [ -z "$RESEND_API_KEY" ]; then read -r -s -p "Resend API key: " RESEND_API_KEY; echo; fi
if [ -z "$EMAIL_FROM" ]; then EMAIL_FROM="UXONIC Books <no-reply@uxonicdigital.com>"; fi

CRON_SECRET="$(openssl rand -hex 32)"
TMP="$(mktemp -d)"
trap 'rm -rf -- "$TMP"' EXIT

echo "▶ 1/3  Function secrets (emails + scheduler key)"
umask 077
{
  echo "CRON_SECRET=$CRON_SECRET"
  echo "RESEND_API_KEY=$RESEND_API_KEY"
  echo "EMAIL_FROM=\"$EMAIL_FROM\""
  echo "SUPPORT_EMAIL=info@uxonicdigital.com"
} > "$TMP/secrets.env"
$CLI secrets set --env-file "$TMP/secrets.env" --yes >/dev/null
echo "   done"

echo "▶ 2/3  Scheduler key in the database vault"
cat > "$TMP/jobs.sql" <<SQL
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select vault.create_secret('$CRON_SECRET', 'cron_secret') where not exists (select 1 from vault.secrets where name = 'cron_secret');
select vault.update_secret(id, '$CRON_SECRET') from vault.secrets where name = 'cron_secret';
SQL
$CLI db query --remote --file "$TMP/jobs.sql" --yes >/dev/null
echo "   done"

echo "▶ 3/3  Schedules"
$CLI db query --remote --yes "select public.schedule_jobs('https://$REF.supabase.co/functions/v1') as jobs;" | grep -o 'uxonic-[a-z-]*' | sort -u | sed 's/^/   ✓ /'

cat <<MSG

✅ Automatic jobs are on.
   Emails go out from: $EMAIL_FROM
   Until uxonicdigital.com is verified in Resend, Resend only delivers to your own Resend account email.
MSG
