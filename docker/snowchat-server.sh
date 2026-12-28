#! /bin/bash
set -eu
cd /app
exec uv run --no-dev uvicorn bin.server:app --host 0.0.0.0 --port 13063 --timeout-keep-alive 15 --ws-ping-interval 10 --ws-ping-timeout 10 --log-config /app/docker/uvicorn-log.yaml
