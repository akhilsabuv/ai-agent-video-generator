#!/bin/sh
set -eu

if [ "${MUSE_TALK_AUTO_SETUP:-true}" = "true" ]; then
  /app/server/scripts/bootstrap-musetalk.sh
fi

exec "$@"
