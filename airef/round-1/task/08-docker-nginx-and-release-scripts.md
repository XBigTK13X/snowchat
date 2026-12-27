# Task 08: Docker, Nginx, Supervisord, and Release Scripts

## Goal
Create the lean production container, reverse proxy, supervisor config, and local developer scripts for `snowchat` following `@snowsuite` (`snowgroove`/`snowstream`) deployment conventions (compatible with self-hosted Docker and `flurry` release workflows) without heavy unused dependencies like PostgreSQL, RabbitMQ, or FFmpeg.

## Relevant Files
- Reference files (read-only):
  - `airef/snow/snowgroove/Dockerfile`
  - `airef/snow/snowgroove/docker/debian.sources`
  - `airef/snow/snowgroove/docker/nginx.conf`
  - `airef/snow/snowgroove/docker/nginx.sh`
  - `airef/snow/snowgroove/docker/snowgroove-server.sh`
  - `airef/snow/snowgroove/docker/supervisord-full.conf`
  - `airef/snow/snowgroove/docker/uvicorn-log.yaml`
  - `airef/snow/snowgroove/script/dev-first-setup.sh`
  - `design/agent.md`
- Files to create:
  - `Dockerfile`
  - `docker/debian.sources`
  - `docker/nginx.conf`
  - `docker/nginx.sh`
  - `docker/snowchat-server.sh`
  - `docker/supervisord-full.conf`
  - `docker/uvicorn-log.yaml`
  - `script/dev-first-setup.sh`
  - `script/dev-run-server.sh`

## Constraints & Edge Cases
- Strictly follow bash coding rules:
  - NEVER use `${VAR:-default}`, `${VAR-default}`, `${VAR:=default}`, or `${VAR=default}` parameter expansion defaults and NEVER assign fallback defaults to env variables. Fail fast with `set -eu` or explicit checks if required inputs are missing.
  - Never add comments to new scripts or configs unless matching standard non-code headers like shebang (`#! /bin/bash`).
- Lean container design:
  - Base image `python:3.12-trixie`, copy `uv` from `ghcr.io/astral-sh/uv:0.11.6`, install only `supervisor` and `nginx` (NO `postgresql`, NO `rabbitmq-server`, NO `ffmpeg`, NO `imagemagick`).
  - Copy `./web-server` to `/app`, remove `.venv/` and `.snowchat/`, run `uv sync`.
  - Copy `./docker` to `/app/docker`, `./script` to `/app/script`, `./expo/dist` to `/app/prod-frontend`, ensure `/app/logs` and `/app/.snowchat` exist.
  - `CMD ["/usr/bin/supervisord", "-c", "/app/docker/supervisord-full.conf"]`.
- `docker/nginx.conf` requirements:
  - Listen on port `10074` (`[::]:10074` and `10074`).
  - Serve `/app/prod-frontend` at `/` with `try_files $uri $uri/ /index.html;` and CORS header.
  - Proxy `/api` to `http://127.0.0.1:10073`.
  - Proxy `/ws` to `http://127.0.0.1:10073` WITH proper WebSocket upgrade headers (`proxy_http_version 1.1;`, `proxy_set_header Upgrade $http_upgrade;`, `proxy_set_header Connection "upgrade";`, `proxy_read_timeout 3600s;`, `proxy_send_timeout 3600s;`).
- `docker/supervisord-full.conf` requirements:
  - Expose `[inet_http_server]` on `*:10075` (`username=snowchat`, `password=snowchat`).
  - Run `[program:nginx]` (`/app/docker/nginx.sh`) and `[program:snowchat-server]` (`/app/docker/snowchat-server.sh`) with `stopasgroup=true`, `killasgroup=true`, logging to `/app/logs/nginx.log` and `/app/logs/web-server.log`.
- `docker/snowchat-server.sh` launches `exec uv run uvicorn bin.server:app --host 0.0.0.0 --port 10073 --timeout-keep-alive 15 --log-config /app/docker/uvicorn-log.yaml`.
- `script/dev-run-server.sh` runs `uv run uvicorn bin.server:app --host 0.0.0.0 --port 10073 --reload` from `web-server/` for local development.
- `script/dev-first-setup.sh` runs `uv sync` in `web-server/` and `npx yarn install` in `expo/`.

## Implementation Steps
- [x] Create `docker/debian.sources`, `docker/uvicorn-log.yaml`, `docker/nginx.conf`, `docker/nginx.sh`, `docker/snowchat-server.sh`, and `docker/supervisord-full.conf`.
- [x] Create `Dockerfile` matching snowsuite release layout (lean Python 3.12 + `uv` + `nginx` + `supervisor`, serving `web-server` on `10073`, `nginx` on `10074`, `supervisord` on `10075`, mounting persistent `.snowchat` volume at `/app/.snowchat`).
- [x] Create `script/dev-first-setup.sh` and `script/dev-run-server.sh` and mark all `.sh` files under `docker/` and `script/` executable (`chmod +x`).

## Verification Steps
- [x] Validate shell script syntax for all scripts: `bash -n docker/nginx.sh docker/snowchat-server.sh script/dev-first-setup.sh script/dev-run-server.sh`.
- [x] Verify no bash parameter default expansion (`:-`, `:=`) exists in any `.sh` script: `grep -rn '\${[^}]*[-:=]' docker/ script/ && exit 1 || echo "Bash conventions OK"`.
- [x] Validate `docker/uvicorn-log.yaml` and `docker/supervisord-full.conf` structure via Python (`configparser` for `supervisord-full.conf`, structural check for `nginx.conf` WebSocket upgrade directives and port `10074` / `10073` / `10075` consistency).
- [x] Run a live local smoke test of `web-server` startup (launching uvicorn on an ephemeral local port or `10073`, curling `/api/health`, and cleanly terminating the process) to confirm the server entrypoint boots cleanly with `--log-config ../docker/uvicorn-log.yaml`.

## Acceptance Criteria
- Lean Docker image definition, nginx WebSocket-capable reverse proxy, supervisord config, and local dev scripts are complete, executable, syntax-checked, and consistent with `snowchat` port assignments (`10073`/`10074`/`10075`).
