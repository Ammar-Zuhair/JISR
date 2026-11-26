#!/usr/bin/env bash
set -euo pipefail
# Optional tools for PostgreSQL/PostgREST integration tests; not used by the app.
if ! command -v psql >/dev/null 2>&1; then
  apt-get update -qq
  apt-get install -y -qq postgresql
fi
POSTGREST_VERSION=v14.18
POSTGREST_DIRECTORY="$(cd "$(dirname "$0")/.." && pwd)/.test-tools"
mkdir -p "$POSTGREST_DIRECTORY"
if [ ! -x "$POSTGREST_DIRECTORY/postgrest" ]; then
  curl -fsSL "https://github.com/PostgREST/postgrest/releases/download/${POSTGREST_VERSION}/postgrest-${POSTGREST_VERSION}-linux-static-x86-64.tar.xz" -o "$POSTGREST_DIRECTORY/postgrest.tar.xz"
  tar -xJf "$POSTGREST_DIRECTORY/postgrest.tar.xz" -C "$POSTGREST_DIRECTORY" postgrest
  rm "$POSTGREST_DIRECTORY/postgrest.tar.xz"
fi
