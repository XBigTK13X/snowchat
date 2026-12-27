#! /bin/bash
set -eu
cd /app
exec uv run uvicorn bin.server:app --host 0.0.0.0 --port 13063 --timeout-keep-alive 15 --log-config /app/docker/uvicorn-log.yaml
