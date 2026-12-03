#!/usr/bin/env bash
# Ship new code to one environment's Lambdas, safely.
#
#   infra/aws/scripts/deploy.sh <staging|production> <api image> <jobs image> <llm image>
#
# Images are ECR URIs pinned by digest (…@sha256:…), never tags, so production runs exactly what staging tested.
#
# Steps:
#   1. update each function's code, wait, and publish a new version (the "live" aliases still point at the old ones)
#   2. migrate: run the database migrations with the new jobs image; stop here if they fail
#   3. check the new API and Anika versions start (a direct invoke of /healthz: settings are checked at start up,
#      so a missing secret or unsafe setting fails here, before any customer sees it)
#   4. move the "live" aliases to the new versions
#   5. check https://api…/readyz end to end (CloudFront, WAF, API Gateway, database); if it fails, move the
#      aliases back to the versions they had before
#
# Needs: aws CLI v2, jq, curl. Credentials: the GitHub OIDC role lumio-deploy-<env> (or an admin locally).
set -euo pipefail

ENV="${1:?environment: staging or production}"
API_IMAGE="${2:?api image URI by digest}"
JOBS_IMAGE="${3:?jobs image URI by digest}"
LLM_IMAGE="${4:?llm image URI by digest}"
REGION="${AWS_REGION:-ap-southeast-2}"
export AWS_REGION="$REGION" AWS_PAGER=""

case "$ENV" in staging|production) ;; *) echo "environment must be staging or production" >&2; exit 2 ;; esac
for img in "$API_IMAGE" "$JOBS_IMAGE" "$LLM_IMAGE"; do
  [[ "$img" == *@sha256:* ]] || { echo "image must be pinned by digest: $img" >&2; exit 2; }
done

param() { aws ssm get-parameter --name "/lumio/$ENV/deploy/$1" --query Parameter.Value --output text; }
log() { printf '%s  %s\n' "$(date -u +%H:%M:%S)" "$*"; }

FN_API="$(param functions/api)"
FN_WORKER="$(param functions/worker)"
FN_MIGRATE="$(param functions/migrate)"
FN_LLM="$(param functions/llm)"
API_URL="$(param urls/api)"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

alias_version() { aws lambda get-alias --function-name "$1" --name live --query FunctionVersion --output text; }

ship() { # function image -> prints the new version
  local fn="$1" image="$2"
  aws lambda update-function-code --function-name "$fn" --image-uri "$image" >/dev/null
  aws lambda wait function-updated-v2 --function-name "$fn"
  aws lambda publish-version --function-name "$fn" --description "deploy ${DEPLOY_SHA:-local} $(date -u +%FT%TZ)" \
    --query Version --output text
}

# The adapter in the API and Anika images takes API Gateway (HTTP API, payload 2.0) events.
http_event() {
  jq -n --arg path "$1" '{
    version: "2.0", routeKey: "$default", rawPath: $path, rawQueryString: "", isBase64Encoded: false,
    headers: {host: "deploy-check", "user-agent": "lumio-deploy"},
    requestContext: {accountId: "deploy", apiId: "deploy", domainName: "deploy-check", requestId: "deploy-check",
      routeKey: "$default", stage: "$default", time: "", timeEpoch: 0,
      http: {method: "GET", path: $path, protocol: "HTTP/1.1", sourceIp: "127.0.0.1", userAgent: "lumio-deploy"}}
  }'
}

invoke() { # function qualifier payload-file -> response in $WORK/out.json; fails on a function error
  local fn="$1" q="$2" payload="$3" err
  err="$(aws lambda invoke --function-name "$fn" --qualifier "$q" --cli-binary-format raw-in-base64-out \
    --payload "fileb://$payload" --query FunctionError --output text "$WORK/out.json")"
  if [[ "$err" != "None" && -n "$err" ]]; then
    echo "$fn:$q failed: $(head -c 2000 "$WORK/out.json")" >&2
    return 1
  fi
}

started() { # function version: the app came up (200, or 403 from the origin check: either way settings passed)
  local fn="$1" v="$2" status
  http_event /healthz >"$WORK/healthz.json"
  invoke "$fn" "$v" "$WORK/healthz.json"
  status="$(jq -r '.statusCode // empty' "$WORK/out.json")"
  [[ "$status" == "200" || "$status" == "403" ]] || { echo "$fn:$v answered ${status:-nothing} to /healthz" >&2; return 1; }
}

log "deploying to $ENV"
OLD_API="$(alias_version "$FN_API")"
OLD_WORKER="$(alias_version "$FN_WORKER")"
OLD_LLM="$(alias_version "$FN_LLM")"
log "live now: api v$OLD_API, worker v$OLD_WORKER, llm v$OLD_LLM"

NEW_API="$(ship "$FN_API" "$API_IMAGE")"
NEW_WORKER="$(ship "$FN_WORKER" "$JOBS_IMAGE")"
NEW_LLM="$(ship "$FN_LLM" "$LLM_IMAGE")"
log "published: api v$NEW_API, worker v$NEW_WORKER, llm v$NEW_LLM"

log "migrating the database"
aws lambda update-function-code --function-name "$FN_MIGRATE" --image-uri "$JOBS_IMAGE" >/dev/null
aws lambda wait function-updated-v2 --function-name "$FN_MIGRATE"
echo '{"source":"deploy"}' >"$WORK/migrate.json"
invoke "$FN_MIGRATE" "\$LATEST" "$WORK/migrate.json"
log "migrations: $(jq -c . "$WORK/out.json")"

log "checking the new versions start"
started "$FN_API" "$NEW_API"
started "$FN_LLM" "$NEW_LLM"

move() { aws lambda update-alias --function-name "$1" --name live --function-version "$2" >/dev/null; }
rollback() {
  log "rolling back to api v$OLD_API, worker v$OLD_WORKER, llm v$OLD_LLM"
  move "$FN_API" "$OLD_API"; move "$FN_WORKER" "$OLD_WORKER"; move "$FN_LLM" "$OLD_LLM"
}

log "moving live aliases"
move "$FN_LLM" "$NEW_LLM"
move "$FN_WORKER" "$NEW_WORKER"
move "$FN_API" "$NEW_API"

log "checking $API_URL/readyz"
ok=""
for _ in 1 2 3 4 5 6; do
  if curl -fsS --max-time 20 "$API_URL/readyz" | jq -e '.ok == true' >/dev/null 2>&1; then ok=1; break; fi
  sleep 10
done
if [[ -z "$ok" ]]; then
  rollback
  echo "readiness check failed after the alias move; rolled back (database migrations stay applied)" >&2
  exit 1
fi
log "deployed: api v$NEW_API, worker v$NEW_WORKER, llm v$NEW_LLM"
