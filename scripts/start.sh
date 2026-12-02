#!/bin/sh
# Container entrypoint: the collector worker (restarted if it exits) plus the web server.
set -e
DB="${DATABASE_PATH:-/data/intern-external.sqlite}"
mkdir -p "$(dirname "$DB")"
# An uploaded database (see docs/deployment.md) replaces the current one at boot, before anything opens it.
if [ -f "$(dirname "$DB")/import.sqlite" ]; then
  rm -f "$DB" "$DB-wal" "$DB-shm"
  mv "$(dirname "$DB")/import.sqlite" "$DB"
  echo "imported database from import.sqlite"
fi

(
  while true; do
    node --experimental-strip-types scripts/collect.ts --watch || echo "worker exited ($?); restarting in 15s"
    sleep 15
  done
) &

exec node_modules/.bin/next start --hostname 0.0.0.0 --port "${PORT:-8080}"
