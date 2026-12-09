#!/bin/sh
set -eu

# The Functions emulator reads secrets from .secret.local and params from
# .env.local, not from the container's environment.
if [ -z "${OPENAI_API_KEY:-}" ]; then
  echo 'WARNING: OPENAI_API_KEY is empty, so the API uses the fake LLM provider (LLM_PROVIDER=fake).' >&2
  export LLM_PROVIDER=fake
  # The fake provider never reads it, but with no value the emulator asks
  # Secret Manager, which a demo- project cannot reach.
  OPENAI_API_KEY=unused
fi
printf 'OPENAI_API_KEY=%s\n' "$OPENAI_API_KEY" > .secret.local

: > .env.local
for name in LLM_PROVIDER FAKE_LLM_MODE OPENAI_MODEL; do
  value=$(printenv "$name" || true)
  if [ -n "$value" ]; then
    printf '%s=%s\n' "$name" "$value" >> .env.local
  fi
done

# Params missing from .env.local take their defaults instead of a prompt.
exec ./node_modules/.bin/firebase emulators:start --non-interactive
