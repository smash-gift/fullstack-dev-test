#!/usr/bin/env bash
# End-to-end smoke test of the compose stack (task 7.2).
#
# Run from the repo root, with Docker running and SEED_DEMO_PASSWORD (6+ chars) set in the local
# env file that compose reads (or exported in your shell):
#   bash scripts/smoke-compose.sh
# Set KEEP_UP=1 to leave the stack running afterwards.
#
# It uses its own compose project (smash-smoke) and subnet, so it never touches a dev stack, and
# `down -v` only removes that project. It plays the BFF from a container inside the compose
# network (nothing is published to the host). It checks:
#   1. 12 requests to /health/live through Traefik show both replicaIds (round robin).
#   2. A real session cookie (Auth emulator ID token -> POST /v1/auth/session) authorizes
#      POST /v1/suggestions with X-Forwarded-Host acme.localhost -> 200; another host -> 403.
#   3. Continuous traffic starts first, then one api replica is stopped: zero failed requests
#      during the graceful drain and afterwards, and the stopped container exits with code 0.
#      There is no retry middleware, so a refused connection would show up as a failure.
set -euo pipefail
cd "$(dirname "$0")/.."

export COMPOSE_SUBNET=172.29.0.0/16
dc() { docker compose -p smash-smoke "$@"; }

cleanup() {
  if [ "${KEEP_UP:-0}" != "1" ]; then
    dc --profile tools down -v --remove-orphans >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

dc up -d --build --wait

echo "== phase 1: load balancing + authenticated call"
dc run --rm --no-deps -T smoke balance

echo "== phase 2: stop one replica while traffic flows"
victim=$(dc ps -q api | head -n 1)
dc run --rm --no-deps -T smoke failover 20 &
client=$!
# Let the client start and warm up on both replicas before stopping one.
sleep 6
docker stop "$victim" >/dev/null
client_status=0
wait "$client" || client_status=$?
exit_code=$(docker inspect -f '{{.State.ExitCode}}' "$victim")
echo "stopped replica exit code: $exit_code"
[ "$client_status" -eq 0 ] || { echo "SMOKE FAIL: requests failed during the drain"; exit 1; }
[ "$exit_code" -eq 0 ] || { echo "SMOKE FAIL: replica did not shut down gracefully"; exit 1; }

echo "SMOKE OK"
