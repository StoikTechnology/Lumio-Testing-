#!/usr/bin/env bash
# Publish the three static sites for one environment and write each one's lumio-config.js.
#
#   infra/aws/scripts/publish_web.sh <staging|production>
#
# Sites (names and buckets from SSM /lumio/<env>/deploy/*):
#   apply  customer journey          apps/journey/site
#   my     customer dashboard        apps/dashboard/out   (run `npm ci && npm run build` in apps/dashboard first)
#   staff  journey + staff console   apps/journey/site, with the console on and Cognito sign in
#
# Settings that aren't secret come from the environment (GitHub environment variables in the workflow):
#   LICENSEE_NAME, LICENSEE_ABN, ACL_NUMBER, CREDIT_GUIDE_URL, PRIVACY_URL   (required: shown to customers)
#   GOOGLE_MAPS_BROWSER_KEY  (optional: a browser key restricted to the apply and staff hostnames in Google Cloud)
#
# Hashed files (assets/, _next/) are cached for a year; pages and lumio-config.js are never cached.
set -euo pipefail

ENV="${1:?environment: staging or production}"
REGION="${AWS_REGION:-ap-southeast-2}"
export AWS_REGION="$REGION" AWS_PAGER=""
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
JOURNEY="$ROOT/apps/journey/site"
DASHBOARD="$ROOT/apps/dashboard/out"

case "$ENV" in staging|production) ;; *) echo "environment must be staging or production" >&2; exit 2 ;; esac
for v in LICENSEE_NAME LICENSEE_ABN ACL_NUMBER CREDIT_GUIDE_URL PRIVACY_URL; do
  [[ -n "${!v:-}" ]] || { echo "$v is not set (GitHub environment variable)" >&2; exit 2; }
done
[[ -f "$JOURNEY/index.html" ]] || { echo "missing $JOURNEY" >&2; exit 2; }
[[ -f "$DASHBOARD/index.html" ]] || { echo "missing $DASHBOARD: build apps/dashboard first" >&2; exit 2; }
if grep -rq '<script>' "$DASHBOARD" --include=*.html; then
  echo "inline scripts in the dashboard build (the CSP blocks them): use npm run build" >&2; exit 2
fi

param() { aws ssm get-parameter --name "/lumio/$ENV/deploy/$1" --query Parameter.Value --output text; }
API_URL="$(param urls/api)"
APPLY_URL="$(param urls/apply)"
MY_URL="$(param urls/my)"
STAFF_URL="$(param urls/staff)"
COGNITO="$(param staff/cognito_domain)"
COGNITO_CLIENT="$(param staff/cognito_client_id)"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# One JSON object per site; jq does the quoting.
env_json() { # console(on|off) console_default_open(on|off)
  jq -n --arg console "$1" --arg open "$2" --arg api "$API_URL" '{
    VITE_LUMIO_API_URL: $api, VITE_DEMO: "off", VITE_DEMO_RUNTIME: "", VITE_DEMO_ARCHIVES: "", VITE_PROTOTYPE_TOOLS: "off",
    VITE_ASSESSMENT_CONSOLE: $console, VITE_CONSOLE_DEFAULT_OPEN: $open,
    VITE_LICENSEE_NAME: env.LICENSEE_NAME, VITE_LICENSEE_ABN: env.LICENSEE_ABN, VITE_ACL_NUMBER: env.ACL_NUMBER,
    VITE_CREDIT_GUIDE_URL: env.CREDIT_GUIDE_URL, VITE_PRIVACY_URL: env.PRIVACY_URL }'
}

write_config() { # file json
  { echo "// Written by infra/aws/scripts/publish_web.sh for $ENV. Not secret: everything here is public."
    printf 'globalThis.__LUMIO_CONFIG__ = Object.freeze(%s);\n' "$2"; } >"$1"
}

stage() { # site source -> $WORK/<site>
  mkdir -p "$WORK/$1"
  cp -R "$2/." "$WORK/$1/"
}

stage apply "$JOURNEY"
write_config "$WORK/apply/lumio-config.js" "$(jq -n --arg api "$API_URL" --arg my "$MY_URL/" \
  --arg maps "${GOOGLE_MAPS_BROWSER_KEY:-}" --argjson env "$(env_json off off)" \
  '{runtime: "api", apiUrl: $api, dashboardUrl: $my, googleMapsKey: $maps, env: $env}')"

stage my "$DASHBOARD"
write_config "$WORK/my/lumio-config.js" "$(jq -n --arg api "$API_URL" --arg apply "$APPLY_URL/" \
  '{runtime: "api", apiUrl: $api, applyUrl: $apply}')"

stage staff "$JOURNEY"
write_config "$WORK/staff/lumio-config.js" "$(jq -n --arg api "$API_URL" --arg my "$MY_URL/" \
  --arg maps "${GOOGLE_MAPS_BROWSER_KEY:-}" --arg domain "$COGNITO" --arg client "$COGNITO_CLIENT" \
  --argjson env "$(env_json on on)" \
  '{runtime: "api", apiUrl: $api, dashboardUrl: $my, googleMapsKey: $maps, env: $env,
    staff: {cognitoDomain: $domain, clientId: $client}}')"

# Nothing from the in-browser demo goes live.
for site in apply staff; do rm -rf "$WORK/$site/pyodide" "$WORK/$site/dashboard"; done

publish() { # site
  local site="$1" bucket dist
  bucket="$(param "web/$site/bucket")"
  dist="$(param "web/$site/distribution")"
  echo "publishing $site to s3://$bucket"
  # Hashed, immutable files first, so no page ever points at a file that isn't there yet.
  aws s3 sync "$WORK/$site" "s3://$bucket" --only-show-errors \
    --exclude '*' --include 'assets/*' --include '_next/static/*' \
    --cache-control 'public, max-age=31536000, immutable'
  aws s3 sync "$WORK/$site" "s3://$bucket" --only-show-errors \
    --exclude 'assets/*' --exclude '_next/static/*' \
    --cache-control 'no-cache'
  # Then remove what this build no longer has.
  aws s3 sync "$WORK/$site" "s3://$bucket" --only-show-errors --delete --exclude 'assets/*' --exclude '_next/static/*' >/dev/null
  aws cloudfront create-invalidation --distribution-id "$dist" --paths '/*' --query Invalidation.Id --output text >/dev/null
}

publish apply
publish my
publish staff
echo "published: $APPLY_URL  $MY_URL  $STAFF_URL"
