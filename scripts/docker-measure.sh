#!/usr/bin/env bash
set -euo pipefail

MIGRATOR_TAG="be-quiz-measure-migrator:$$"
APP_TAG="be-quiz-measure-app:$$"
SKIP_NOCACHE=0

for arg in "$@"; do
  case "$arg" in
    --skip-nocache)
      SKIP_NOCACHE=1
      ;;
    *)
      echo "Unknown option: $arg" >&2
      echo "Usage: $0 [--skip-nocache]" >&2
      exit 1
      ;;
  esac
done

cleanup() {
  docker rmi -f "$MIGRATOR_TAG" "$APP_TAG" >/dev/null 2>&1 || true
}
trap cleanup EXIT

format_mib() {
  awk -v b="$1" 'BEGIN { printf "%.2f MiB (%.1f MB)", b / 1048576, b / 1000000 }'
}

measure_target() {
  local target="$1"
  local tag="$2"
  local cold_secs="skipped"

  if [[ "$SKIP_NOCACHE" -eq 0 ]]; then
    local t0 t1
    t0=$(date +%s)
    docker build --no-cache --target "$target" -t "$tag" . >/dev/null
    t1=$(date +%s)
    cold_secs="$((t1 - t0))s"
  fi

  local w0 w1 warm_secs
  w0=$(date +%s)
  docker build --target "$target" -t "$tag" . >/dev/null
  w1=$(date +%s)
  warm_secs="$((w1 - w0))s"

  local bytes layers
  bytes="$(docker image inspect --format '{{.Size}}' "$tag")"
  layers="$(docker history -q "$tag" | wc -l | tr -d ' ')"

  echo "=== Target: $target ($tag) ==="
  echo "Cold build (--no-cache): $cold_secs"
  echo "Warm cached build:        $warm_secs"
  echo "Image size:               $(format_mib "$bytes") [$bytes bytes]"
  echo "Layer count:              $layers"
  echo "Unpacked /app breakdown:"
  docker run --rm --entrypoint sh "$tag" -c \
    "du -sh /app /app/* 2>/dev/null | sort -hr && echo '-- top /app/node_modules --' && du -sh /app/node_modules/.prisma /app/node_modules/@*/* /app/node_modules/[!@.]* 2>/dev/null | sort -hr | head -n 15"
  echo ""
}

echo "==> Measuring Docker build targets (migrator + runner)..."
measure_target "migrator" "$MIGRATOR_TAG"
measure_target "runner" "$APP_TAG"

MIGRATOR_BYTES="$(docker image inspect --format '{{.Size}}' "$MIGRATOR_TAG")"
APP_BYTES="$(docker image inspect --format '{{.Size}}' "$APP_TAG")"
TOTAL_BYTES="$((MIGRATOR_BYTES + APP_BYTES))"

echo "=== Summary ==="
echo "migrator: $(format_mib "$MIGRATOR_BYTES") [$MIGRATOR_BYTES bytes]"
echo "runner:   $(format_mib "$APP_BYTES") [$APP_BYTES bytes]"
echo "combined: $(format_mib "$TOTAL_BYTES") [$TOTAL_BYTES bytes]"
