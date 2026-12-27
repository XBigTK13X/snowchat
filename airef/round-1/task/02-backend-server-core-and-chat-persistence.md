# Task 02: Backend Server Core and JSONL Chat Persistence

## Goal
Initialize the Python 3.12 FastAPI backend under `web-server/` using `uv`, implementing configuration loading (`SNOWCHAT_*` env vars), flat `.jsonl` chat persistence, REST endpoints, and the WebSocket chat layer (`hello`/`welcome`, `chat_send`/`chat_message`/`chat_history`, `ping`/`pong`).

## Relevant Files
- Design reference:
  - `design/protocol.md`
  - `airef/snow/snowgroove/web-server/pyproject.toml` (reference for `uv` and ruff formatting style)
  - `airef/snow/snowgroove/web-server/settings.py` (reference for `Config` + `<APP>_<UPPER_KEY>` env override pattern)
- Files to create:
  - `web-server/pyproject.toml`
  - `web-server/settings.py`
  - `web-server/bin/server.py`
  - `web-server/bin/test/__init__.py`
  - `web-server/bin/test/test_chat.py`

## Constraints & Edge Cases
- Keep the server minimal and lightweight (target ~150-200 lines of core server logic across `bin/server.py`, even after Task 03 adds signaling and HA webhook). No database, no RabbitMQ, no media server.
- Python 3.12+ managed with `uv`. Minimal dependencies only: `fastapi`, `uvicorn[standard]`, `httpx`, `pytest`.
- Never use `pathlib` `/` path-joining operator; use `os.path.join` and `os.makedirs`.
- Never add comments to new code; never use single-character variable names (`ii` for loop indices).
- `.jsonl` persistence edge cases:
  - Parent directory of `chat_log_path` must be created automatically if missing.
  - Reading history when the file does not exist yet must return `[]`.
  - Malformed/truncated lines in `.jsonl` must be skipped safely without crashing history reads.
  - Concurrent writes must be serialized with an `asyncio.Lock` and flushed immediately to disk.
  - `chat_send` must trim whitespace, reject empty messages (returning an `error` message to the sender), and cap text length (e.g. 4000 chars).
  - `history` limit must be clamped to a safe range (`1` to `500`, default `config.history_limit` = `100`).
- CORS middleware must allow `*` (matching `snowgroove`/`snowstream` LAN usage).

## Implementation Steps
- [ ] Create `web-server/pyproject.toml` targeting Python `>=3.12` with dependencies `fastapi`, `uvicorn[standard]`, `httpx`, and `pytest`, plus `[tool.ruff.format]` `quote-style = "single"`.
- [ ] Run `cd web-server && uv sync` to create the lockfile and virtual environment.
- [ ] Create `web-server/settings.py` with a `Config` class and automatic `SNOWCHAT_<UPPER_KEY>` environment variable overrides (coercing booleans and integers appropriately):
  - `server_version = '0.1.0'`
  - `host = '0.0.0.0'`
  - `port = 10073`
  - `app_data_dir = '.snowchat'`
  - `chat_log_path = ''` (derived as `os.path.join(app_data_dir, 'chat.jsonl')` unless explicitly overridden via `SNOWCHAT_CHAT_LOG_PATH`)
  - `history_limit = 100`
  - `max_message_length = 4000`
  - `app_scheme = 'snowchat'`
  - `ha_webhook_url = ''`
  - `ha_auth_token = ''`
  - `call_notify_cooldown_seconds = 30`
  - `log_level = 'INFO'`
- [ ] Create `web-server/bin/server.py` implementing:
  - `ChatStore` (or compact helper functions) for append-only `.jsonl` writing (`asyncio.Lock`) and tail reading last `N` valid JSON objects.
  - `ConnectionHub` tracking connected WebSocket clients (`peer_id`, `display_name`, `websocket`) and room state scaffold (`rooms` dict ready for Task 03).
  - FastAPI `app` with CORS, `GET /api/health`, `GET /api/chat/history`, `GET /api/rooms`, and `WS /ws` (also aliased at `/api/ws` if helpful for reverse-proxy compatibility).
  - WebSocket handling for `hello` -> `welcome` (including tail `history` and `rooms`), `chat_send` -> persist + broadcast `chat_message` to all connected clients, `chat_history` -> reply with `chat_history`, `ping` -> `pong`, and malformed JSON / unknown type -> `error`.
  - Clean disconnect removal and graceful handling of broken client sockets during broadcast.
- [ ] Create `web-server/bin/test/test_chat.py` using FastAPI `TestClient` and `tmp_path` (via `os.path.join(str(tmp_path), 'chat.jsonl')`) to test:
  - `GET /api/health` returns `200` with status and version.
  - Empty history returns `[]` before any messages are sent.
  - Two WebSocket clients connect with `hello`, receive `welcome`, one sends `chat_send`, both receive `chat_message` with valid `id`, `sender_id`, `sender_name`, `text`, `timestamp`.
  - Messages persist to the `.jsonl` file and are returned by both `GET /api/chat/history` and a freshly connected client's `welcome.history`.
  - History tail limiting works accurately when more messages than `limit` exist.
  - Malformed lines in `.jsonl` are ignored safely when reading history.
  - Empty/whitespace `chat_send` and overly long messages return an `error` event and are not persisted.
  - `ping` returns `pong`.

## Verification Steps
- [ ] Run backend tests: `cd web-server && uv run pytest bin/test/test_chat.py -v` and confirm all tests pass.
- [ ] Verify server imports and starts cleanly: `cd web-server && uv run python -c "import sys; sys.path.insert(0, '.'); from bin.server import app; print(len(app.routes))"`.
- [ ] Check `web-server/settings.py` and `web-server/bin/server.py` have no comments, no single-character variable names, and no `pathlib` `/` usage.

## Acceptance Criteria
- `web-server/` runs cleanly via `uv`, persists chat messages line-by-line in `.jsonl`, serves recent history over HTTP and WebSocket, broadcasts live chat messages to all connected clients, and passes all unit tests.
