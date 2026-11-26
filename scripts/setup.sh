#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Reinstall optional local database test tools after container replacement.
./scripts/install-test-tools.sh
npm ci --no-audit --no-fund
npm run build
./scripts/start-services.sh
