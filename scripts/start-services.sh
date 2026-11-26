#!/usr/bin/env bash
set -euo pipefail
PROJECT_DIRECTORY="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_DIRECTORY"
npm run db:check
# Refuse to take over listeners belonging to another application.
if ss -H -ltn '( sport = :3001 )' | rg -q .; then
  if ! systemctl is-active --quiet jisr-backend-3001; then
    echo 'Port 3001 is already occupied by another service.' >&2
    exit 1
  fi
fi
if ss -H -ltn '( sport = :3000 )' | rg -q .; then
  if ! systemctl is-active --quiet jisr-web-3000 && ! systemctl is-active --quiet jisr-frontend-3000; then
    echo 'Port 3000 is already occupied by another service.' >&2
    exit 1
  fi
fi
# Stop only the previous Jisr service owned by this project.
if systemctl is-active --quiet jisr-web-3000; then
  systemctl stop jisr-web-3000
fi
if systemctl is-active --quiet jisr-backend-3001; then
  systemctl restart jisr-backend-3001
else
  systemd-run --unit=jisr-backend-3001 --description='Jisr Supabase backend on port 3001' --collect --service-type=exec --working-directory="$PROJECT_DIRECTORY/backend" --property=Restart=on-failure --property=RestartSec=2s --setenv=NODE_ENV=production /usr/bin/node src/index.js
fi
if systemctl is-active --quiet jisr-frontend-3000; then
  systemctl restart jisr-frontend-3000
else
  systemd-run --unit=jisr-frontend-3000 --description='Jisr frontend on port 3000' --collect --service-type=exec --working-directory="$PROJECT_DIRECTORY/frontend" --property=Restart=on-failure --property=RestartSec=2s /usr/bin/node server.js
fi
