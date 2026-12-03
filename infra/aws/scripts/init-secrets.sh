#!/usr/bin/env bash
# Put the operator secrets for one environment into Secrets Manager (lumio/<env>/operator).
#
#   infra/aws/scripts/init-secrets.sh <staging|production>                 first time, or to change provider keys
#   infra/aws/scripts/init-secrets.sh <staging|production> rotate-data-key  new encryption key first; old ones kept
#
# Run it from your own machine with an admin profile, never in CI: these values must not reach Terraform state,
# GitHub, logs or your shell history. Keys are generated here (openssl); provider keys are typed in (hidden).
# Nothing is printed. After a change, deploy (or wait for Lambdas to recycle) so they read the new values.
#
# What goes in:
#   DATA_KEYS          "k<date>:<64 hex>,…" AES-256-GCM keys for sealed personal data. The first one seals; all open.
#   LOOKUP_KEY         64 hex. HMAC key for searchable hashes (member email or mobile). Never rotate it casually:
#                      existing lookups stop matching.
#   ANTHROPIC_API_KEY  Anika (the LLM service)
#   ABR_GUID           ABN lookups
#   ORIGOID_API_KEY, ORIGOID_WEBHOOK_SECRET   identity checks (IDENTITY_PROVIDER=origoid)
#   ETHERSCAN_API_KEY  digital currency wallet reads (optional)
set -euo pipefail
umask 077

ENV="${1:?environment: staging or production}"
ACTION="${2:-set}"
REGION="${AWS_REGION:-ap-southeast-2}"
export AWS_REGION="$REGION" AWS_PAGER=""
NAME="lumio/$ENV/operator"

case "$ENV" in staging|production) ;; *) echo "environment must be staging or production" >&2; exit 2 ;; esac
for tool in openssl jq aws; do command -v "$tool" >/dev/null || { echo "needs $tool" >&2; exit 2; }; done
set +o history 2>/dev/null || true

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
CURRENT="$WORK/current.json"
NEXT="$WORK/next.json"

# The current value, straight into a private temp file (never printed). Starting empty is only safe when the
# secret has never had a value: any other error (access, KMS, throttling, wrong profile) stops here, because
# carrying on would replace DATA_KEYS and make every sealed record unreadable.
if ! aws secretsmanager get-secret-value --secret-id "$NAME" --query SecretString --output text >"$CURRENT" 2>"$WORK/err"; then
  if grep -q "ResourceNotFoundException" "$WORK/err" && grep -qi "secret value\|AWSCURRENT" "$WORK/err"; then
    echo '{}' >"$CURRENT"
  else
    echo "couldn't read $NAME (nothing changed):" >&2
    sed 's/^/  /' "$WORK/err" >&2
    exit 1
  fi
fi
if ! jq -e 'type == "object"' "$CURRENT" >/dev/null 2>&1; then
  echo "$NAME holds something that isn't a JSON object; fix it in the console first (nothing changed)" >&2
  exit 1
fi

new_key() { echo "k$(date -u +%Y%m%d%H%M):$(openssl rand -hex 32)"; }

ask() { # NAME prompt -> sets the value in $NEXT when something is typed; Enter keeps the current one
  local key="$1" prompt="$2" have value
  have="$(jq -r --arg k "$key" 'if (.[$k] // "") == "" then "not set" else "set" end' "$NEXT")"
  read -r -s -p "$prompt [$have; Enter keeps it]: " value; echo
  if [[ -n "$value" ]]; then
    jq --arg k "$key" --arg v "$value" '.[$k] = $v' "$NEXT" >"$NEXT.tmp" && mv "$NEXT.tmp" "$NEXT"
  fi
}

cp "$CURRENT" "$NEXT"
case "$ACTION" in
  set)
    if [[ "$(jq -r '.DATA_KEYS // ""' "$NEXT")" == "" ]]; then
      jq --arg v "$(new_key)" '.DATA_KEYS = $v' "$NEXT" >"$NEXT.tmp" && mv "$NEXT.tmp" "$NEXT"
      echo "DATA_KEYS: generated"
    fi
    if [[ "$(jq -r '.LOOKUP_KEY // ""' "$NEXT")" == "" ]]; then
      jq --arg v "$(openssl rand -hex 32)" '.LOOKUP_KEY = $v' "$NEXT" >"$NEXT.tmp" && mv "$NEXT.tmp" "$NEXT"
      echo "LOOKUP_KEY: generated"
    fi
    ask ANTHROPIC_API_KEY "Anthropic API key"
    ask ABR_GUID "ABR web services GUID"
    ask ORIGOID_API_KEY "OrigoID API key"
    ask ORIGOID_WEBHOOK_SECRET "OrigoID webhook signing secret"
    ask ETHERSCAN_API_KEY "Etherscan API key (optional)"
    ;;
  rotate-data-key)
    [[ "$(jq -r '.DATA_KEYS // ""' "$NEXT")" != "" ]] || { echo "no DATA_KEYS yet: run without rotate-data-key first" >&2; exit 2; }
    jq --arg v "$(new_key)" '.DATA_KEYS = ($v + "," + .DATA_KEYS)' "$NEXT" >"$NEXT.tmp" && mv "$NEXT.tmp" "$NEXT"
    echo "DATA_KEYS: new key added first (new data is sealed with it; older keys still open older data)"
    ;;
  *) echo "unknown action: $ACTION (set or rotate-data-key)" >&2; exit 2 ;;
esac

if cmp -s "$CURRENT" "$NEXT"; then
  echo "nothing changed"
  exit 0
fi
aws secretsmanager put-secret-value --secret-id "$NAME" --secret-string "file://$NEXT" --query VersionId --output text >/dev/null
echo "saved $NAME (keys: $(jq -r 'keys | join(", ")' "$NEXT"))"
