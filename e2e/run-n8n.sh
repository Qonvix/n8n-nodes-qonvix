#!/usr/bin/env sh
# Runs n8n locally in Docker with n8n-nodes-qonvix loaded from the tarball in ../dist-pack, so the
# nodes can be tried end to end before the package is on npm.
#
#   cd connectors/n8n && npm ci && npm run pack:tarball
#   N8N_WEBHOOK_URL=https://<your-tunnel-host>/ sh e2e/run-n8n.sh
#
# Then open http://localhost:5678, add a "Qonvix AI API" credential (an API key from a TEST
# workspace, never production), import e2e/workflow.json and pick the credential in both Qonvix
# nodes. Activate the workflow (Qonvix AI shows a new webhook subscription in Settings ›
# Developers), then create a contact in Qonvix AI named "n8n trigger <anything>": the trigger
# receives contact.created and the workflow creates "n8n e2e <anything> (from the trigger)" with
# another number (the If node stops the loop: that contact's own event does not match).
# Deactivate the workflow: the subscription must disappear.
#
# Qonvix AI delivers webhooks only to public https URLs, so N8N_WEBHOOK_URL must be a tunnel to
# port 5678 (for example `cloudflared tunnel --url http://localhost:5678` or `ngrok http 5678`).
#
# The package is loaded the way n8n documents for local nodes (N8N_CUSTOM_EXTENSIONS), so its node
# types are CUSTOM.qonvix and CUSTOM.qonvixTrigger here; once installed from npm they are
# n8n-nodes-qonvix.qonvix and n8n-nodes-qonvix.qonvixTrigger.
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
PKG_DIR=$(cd "$HERE/.." && pwd)
VERSION=$(node -p "require('$PKG_DIR/package.json').version")
TARBALL="$PKG_DIR/dist-pack/n8n-nodes-qonvix-$VERSION.tgz"
N8N_IMAGE=${N8N_IMAGE:-docker.n8n.io/n8nio/n8n:2.50.7}
EXTRACT_DIR=${EXTRACT_DIR:-"$PKG_DIR/dist-pack/extracted-$VERSION"}

if [ ! -f "$TARBALL" ]; then
  echo "No tarball at $TARBALL. Build it first: cd connectors/n8n && npm run pack:tarball" >&2
  exit 1
fi
: "${N8N_WEBHOOK_URL:?Set N8N_WEBHOOK_URL to a public https URL that reaches port 5678 (a tunnel).}"

rm -rf "$EXTRACT_DIR"
mkdir -p "$EXTRACT_DIR"
tar -xzf "$TARBALL" -C "$EXTRACT_DIR"

# DETACH=1 runs it in the background (docker logs -f n8n-qonvix-e2e); otherwise it runs in the
# foreground until Ctrl-C. Either way the container is removed when it stops.
if [ "${DETACH:-0}" = "1" ]; then RUN_MODE=-d; else RUN_MODE=-it; fi

docker run --rm "$RUN_MODE" --name n8n-qonvix-e2e \
  -p 127.0.0.1:5678:5678 \
  -e N8N_WEBHOOK_URL="$N8N_WEBHOOK_URL" \
  -e WEBHOOK_URL="$N8N_WEBHOOK_URL" \
  -e N8N_CUSTOM_EXTENSIONS=/opt/n8n-custom \
  -e NODE_PATH=/usr/local/lib/node_modules/n8n/node_modules \
  -e GENERIC_TIMEZONE=Asia/Kolkata \
  -v "$EXTRACT_DIR/package:/opt/n8n-custom/n8n-nodes-qonvix:ro" \
  -v n8n-qonvix-e2e:/home/node/.n8n \
  "$N8N_IMAGE"
