#!/usr/bin/env bash
set -euo pipefail

SMOKE_PORT="${SMOKE_PORT:-13000}"
PROJECT="be-quiz-smoke-$$"
TMP_BASE="/tmp/opencode"
if [[ ! -d "$TMP_BASE" ]]; then
  TMP_BASE="${TMPDIR:-/tmp}"
fi
OVERRIDE_FILE="$(mktemp "$TMP_BASE/be-quiz-smoke-XXXXXX.yml")"

cleanup() {
  local exit_code=$?
  local compose_args=(-p "$PROJECT" --env-file /dev/null -f docker-compose.prod.yml)
  if [[ -n "${OVERRIDE_FILE:-}" && -f "$OVERRIDE_FILE" ]]; then
    compose_args+=(-f "$OVERRIDE_FILE")
  fi

  if [[ "$exit_code" -ne 0 ]]; then
    echo "::error::Docker Compose smoke test failed (exit $exit_code). Dumping container logs:"
    docker compose "${compose_args[@]}" ps -a || true
    docker compose "${compose_args[@]}" logs --tail=80 || true
  fi

  docker compose "${compose_args[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
  rm -f "${OVERRIDE_FILE:-}"
}
trap cleanup EXIT

SMOKE_PIN_PEPPER="$(node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))")"

cat >"$OVERRIDE_FILE" <<EOF
services:
  app:
    environment:
      PIN_PEPPER: "${SMOKE_PIN_PEPPER}"
    ports:
      - "127.0.0.1:${SMOKE_PORT}:3000"
EOF

COMPOSE_ARGS=(-p "$PROJECT" --env-file /dev/null -f docker-compose.prod.yml -f "$OVERRIDE_FILE")

echo "==> Building and booting production Docker Compose stack ($PROJECT)..."
docker compose "${COMPOSE_ARGS[@]}" up -d --build

MIGRATE_CID="$(docker compose "${COMPOSE_ARGS[@]}" ps -a -q migrate)"
APP_CID="$(docker compose "${COMPOSE_ARGS[@]}" ps -q app)"

if [[ -z "$MIGRATE_CID" || -z "$APP_CID" ]]; then
  echo "Expected both migrate and app container IDs to be resolved." >&2
  exit 1
fi

MIGRATE_STATE="$(docker inspect --format '{{.State.Status}}:{{.State.ExitCode}}' "$MIGRATE_CID")"
if [[ "$MIGRATE_STATE" != "exited:0" ]]; then
  echo "Expected migrate container state exited:0, got $MIGRATE_STATE" >&2
  exit 1
fi
echo "✓ migrate container completed cleanly ($MIGRATE_STATE)"

echo "==> Waiting up to 120s for app healthcheck..."
HEALTH_STATUS=""
for _ in $(seq 1 60); do
  HEALTH_STATUS="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$APP_CID")"
  if [[ "$HEALTH_STATUS" == "healthy" ]]; then
    break
  fi
  if [[ "$HEALTH_STATUS" == "unhealthy" || "$HEALTH_STATUS" == "exited" || "$HEALTH_STATUS" == "dead" ]]; then
    echo "app container entered terminal state: $HEALTH_STATUS" >&2
    exit 1
  fi
  sleep 2
done

if [[ "$HEALTH_STATUS" != "healthy" ]]; then
  echo "Timed out waiting for app container healthcheck (last status: $HEALTH_STATUS)" >&2
  exit 1
fi
echo "✓ app container is healthy"

echo "==> Verifying GET /auth/login returns 200..."
node -e "
  (async () => {
    const res = await fetch('http://127.0.0.1:${SMOKE_PORT}/auth/login', { redirect: 'manual' });
    if (res.status !== 200) {
      throw new Error('Expected GET /auth/login status 200, got ' + res.status);
    }
    console.log('✓ GET /auth/login -> 200');
  })().catch((err) => { console.error(err); process.exit(1); });
"

PNG_B64="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="

echo "==> Writing runtime asset to /app/public/uploads/smoke-check.png as UID 1001..."
docker compose "${COMPOSE_ARGS[@]}" exec -T app node -e "
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = path.join(process.cwd(), 'public', 'uploads');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'smoke-check.png'), Buffer.from('${PNG_B64}', 'base64'));
"

echo "==> Verifying runtime GET /uploads/smoke-check.png without restarting app..."
node -e "
  (async () => {
    const expected = Buffer.from('${PNG_B64}', 'base64');
    const res = await fetch('http://127.0.0.1:${SMOKE_PORT}/uploads/smoke-check.png');
    if (res.status !== 200) {
      throw new Error('Expected GET /uploads/smoke-check.png status 200, got ' + res.status);
    }
    const contentType = res.headers.get('content-type');
    if (contentType !== 'image/png') {
      throw new Error('Expected content-type image/png, got ' + contentType);
    }
    const nosniff = res.headers.get('x-content-type-options');
    if (nosniff !== 'nosniff') {
      throw new Error('Expected x-content-type-options nosniff, got ' + nosniff);
    }
    const body = Buffer.from(await res.arrayBuffer());
    if (!body.equals(expected)) {
      throw new Error('Response bytes do not match uploaded PNG (' + body.length + ' vs ' + expected.length + ')');
    }
    console.log('✓ GET /uploads/smoke-check.png -> 200 (image/png, nosniff, ' + body.length + ' bytes)');
  })().catch((err) => { console.error(err); process.exit(1); });
"

echo "Docker Compose production smoke test passed."
