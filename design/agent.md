# Snowchat architecture overview

Snowchat is a self-hosted LAN-first family voice, video, and persistent text chat app. Expo and `@snowsuite/expo-snowui` provide the client shell; native dev builds use `react-native-webrtc`. Direct WebRTC mesh carries media over LAN or bidirectional VPN, with no STUN, TURN, SFU, MCU, or external media server. A small FastAPI service handles chat, presence, and signaling, and appends chat records to a flat JSONL file. Home Assistant optionally delivers incoming call alerts while the app sleeps.

## Repository layout

- `web-server/`: Python 3.12+ FastAPI backend, configuration, tests, and JSONL persistence.
- `expo/`: Expo client for native and web, with audio/camera permissions, deep linking, and platform WebRTC adapters.
- `docker/`: nginx, supervisord, and server runtime configuration.
- `script/`: development setup and server launch scripts.
- `home-assistant/`: webhook notification automation template.
- `design/`: architecture and integration contracts.
- `airef/`: planning and read-only reference material.

## Runtime topology

- `13063`: FastAPI HTTP and WebSocket backend.
- `13064`: nginx frontend, reverse proxying `/api` and `/ws` to the backend.
- `13065`: supervisord HTTP interface.

A container runs nginx and the backend under supervisord, serves the Expo export from `/app/prod-frontend`, and persists `/app/.snowchat` as a volume. Mobile and web clients connect to the API and exchange media directly. No external database, third-party chat service, or app-level APNs/FCM integration is required. The FastAPI entry point is `web-server/bin/server.py`, with room state in `web-server/bin/rooms.py` and persistence in `web-server/bin/chat_store.py`. The app slug and URL scheme are `snowchat`. The Android package and iOS bundle ID are `com.simplepathstudios.snowchat`.

## Backend environment

- `SNOWCHAT_APP_DATA_DIR` defaults to `.snowchat` relative to the server working directory. `SNOWCHAT_CHAT_LOG_PATH` overrides the default `chat.jsonl` file in that directory.
- `SNOWCHAT_HISTORY_LIMIT` defaults to `100` recent messages. `SNOWCHAT_MAX_MESSAGE_LENGTH` defaults to `4000` characters.
- `SNOWCHAT_HA_WEBHOOK_URL` enables call alerts when set. `SNOWCHAT_HA_AUTH_TOKEN` supplies an optional bearer token. `SNOWCHAT_CALL_NOTIFY_COOLDOWN_SECONDS` defaults to `30`.
- `SNOWCHAT_APP_SCHEME` defaults to `snowchat` and controls links sent to Home Assistant. `SNOWCHAT_SERVER_VERSION` defaults to `0.1.0` and is reported by the health endpoint.
- `SNOWCHAT_HOST`, `SNOWCHAT_PORT`, and `SNOWCHAT_LOG_LEVEL` are loaded by `web-server/settings.py`. The supplied entry points set the Uvicorn bind address and port via CLI, and the container sets logging via `docker/uvicorn-log.yaml`.

Run `uv run pytest -v` from `web-server/` and `npm test` from `expo/`. The backend household workflow runs in `web-server/bin/test/test_e2e_flow.py`.

[Protocol](protocol.md) defines message formats, lifecycle, and deep links. [Home Assistant](home-assistant.md) defines webhook and notification integration.
