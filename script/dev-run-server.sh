#! /bin/bash
set -eu
cd "$(dirname "$(realpath "$0")")/../web-server"
exec uv run uvicorn bin.server:app --host 0.0.0.0 --port 13063 --reload
