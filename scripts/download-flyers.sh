#!/usr/bin/env bash
set -euo pipefail

DEST_DIR="${1:-${HOME}/Downloads/test}"
DOKPLOY_HOST="${DOKPLOY_HOST:-dokploy.marcbogaerts.be}"
DOKPLOY_SSH_USER="${DOKPLOY_SSH_USER:-root}"
DOKPLOY_SSH_KEY="${DOKPLOY_SSH_KEY:-${HOME}/.ssh/id_ed25519_hostinger}"
DOKPLOY_VOLUME="${DOKPLOY_VOLUME:-be-quiz-8c0dsm_uploads_data}"

if [[ ! -f "$DOKPLOY_SSH_KEY" ]]; then
  echo "SSH key not found: $DOKPLOY_SSH_KEY" >&2
  exit 1
fi

TARGET_HOST="$DOKPLOY_HOST"
if RESOLVED_IP="$(getent ahostsv4 "$DOKPLOY_HOST" 2>/dev/null | awk '{print $1; exit}')" && [[ -n "$RESOLVED_IP" ]]; then
  TARGET_HOST="$RESOLVED_IP"
fi

SSH_OPTS=(-i "$DOKPLOY_SSH_KEY" -o BatchMode=yes -o ConnectTimeout=5)
REMOTE="${DOKPLOY_SSH_USER}@${TARGET_HOST}"

mkdir -p "$DEST_DIR"

echo "Resolving volume '$DOKPLOY_VOLUME' on $DOKPLOY_HOST ($TARGET_HOST)..."
MOUNT_PATH="$(ssh "${SSH_OPTS[@]}" "$REMOTE" "docker volume inspect '$DOKPLOY_VOLUME' --format '{{ .Mountpoint }}'")"

if [[ -z "$MOUNT_PATH" ]]; then
  echo "Could not resolve mountpoint for volume '$DOKPLOY_VOLUME'." >&2
  exit 1
fi

FLYER_LIST="$(ssh "${SSH_OPTS[@]}" "$REMOTE" "find '$MOUNT_PATH' -maxdepth 1 -type f \\( -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.png' -o -iname '*.webp' \\) -printf '%f\n' | sort")"

if [[ -z "$FLYER_LIST" ]]; then
  echo "No flyer images found in $MOUNT_PATH."
  exit 0
fi

COUNT="$(printf '%s\n' "$FLYER_LIST" | wc -l | tr -d ' ')"
echo "Downloading $COUNT flyer(s) to $DEST_DIR..."

ssh "${SSH_OPTS[@]}" "$REMOTE" "find '$MOUNT_PATH' -maxdepth 1 -type f \\( -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.png' -o -iname '*.webp' \\) -printf '%f\0' | tar -C '$MOUNT_PATH' --null -T - -cf -" \
  | tar -C "$DEST_DIR" -xf -

echo "Done ($COUNT flyer(s) synced to $DEST_DIR):"
printf '%s\n' "$FLYER_LIST" | sed 's/^/  - /'
