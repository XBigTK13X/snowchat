# Task 01: Repository Scaffold and Architecture Docs

## Goal
Create the root project configuration files and design documentation for `snowchat`, a self-hosted LAN-first family voice, video, and persistent text chat app following `@snowsuite` (`snowgroove` and `snowstream`) conventions.

## Relevant Files
- Reference repos (read-only):
  - `airef/snow/snowgroove/.gitignore`
  - `airef/snow/snowgroove/.prettierrc`
  - `airef/snow/snowstream/design/agent.md`
  - `airef/setup-prompt.txt`
- Files to create:
  - `.gitignore`
  - `.prettierrc`
  - `README.md`
  - `design/agent.md`
  - `design/protocol.md`
  - `design/home-assistant.md`

## Constraints & Conventions
- App name/slug: `snowchat`, package/bundle ID: `com.simplepathstudios.snowchat`, URL scheme: `snowchat`.
- Dedicated ports (non-conflicting with `snowstream` 8000/906x and `snowgroove` 1006x):
  - `10073`: FastAPI + WebSocket backend (`web-server`)
  - `10074`: `nginx` web frontend + reverse proxy (`/api` and `/ws`)
  - `10075`: `supervisord` HTTP interface
- Zero cloud dependencies: no STUN/TURN servers (`iceServers: []`), no APNs/FCM, no third-party chat service, no external database or media server (SFU/MCU).
- Keep backend minimal (target ~150-200 lines of core server code) with flat `.jsonl` message persistence.
- Follow user coding rules across all documented code snippets and conventions:
  - No comments in source code files.
  - No single-character variable names (`ii` for loop indices).
  - No ending semicolons in JS/TS.
  - No `StyleSheet` in React Native/Expo; plain style objects placed above the component using them.
  - No `pathlib` `/` operator in Python.
  - No bash `${VAR:-default}` parameter expansion defaults.

## Implementation Steps
- [ ] Create `.gitignore` modeled on `airef/snow/snowgroove/.gitignore`, replacing `.snowgroove/` with `.snowchat/` and ensuring `airef/` is not ignored while build outputs, `.venv/`, `node_modules/`, `expo/android/`, `expo/ios/`, `expo/dist/`, and `.snowchat/` are ignored.
- [ ] Create `.prettierrc` matching `airef/snow/snowgroove/.prettierrc` (`trailingComma: "es5"`, `tabWidth: 4`, `semi: false`, `singleQuote: true`, `printWidth: 256`).
- [ ] Create `design/protocol.md` specifying the complete, authoritative contract for all subsequent tasks:
  - `.jsonl` message record schema (`id`, `sender_id`, `sender_name`, `text`, `timestamp` in ISO-8601 UTC).
  - HTTP endpoints: `GET /api/health`, `GET /api/chat/history?limit=100`, `GET /api/rooms`.
  - WebSocket endpoint `/ws` message schemas (both directions): `hello`, `welcome`, `chat_send`, `chat_message`, `chat_history`, `room_join`, `room_joined`, `peer_joined`, `room_leave`, `peer_left`, `rooms_update`, `signal_offer`, `signal_answer`, `signal_ice`, `media_state`, `peer_media_state`, `ping`, `pong`, `error`.
  - Peer-to-peer mesh negotiation rules (4-6 participants, `iceServers: []`, Perfect Negotiation polite/impolite tie-breaking via `localPeerId < remotePeerId`, ICE restart on `disconnected` after grace period or `failed` with backoff).
  - Deep link URL formats: `snowchat://join/<room-id>` (plus optional `?audio=1&video=0` and defensive unwrap for `deep-link://snowchat://join/<room-id>`).
- [ ] Create `design/home-assistant.md` specifying:
  - Outgoing server webhook POST payload (`event`, `room_id`, `caller_id`, `caller_name`, `media`, `deep_link`, `android_click_action`, `ios_url`, `timestamp`).
  - Environment variables (`SNOWCHAT_HA_WEBHOOK_URL`, `SNOWCHAT_HA_AUTH_TOKEN`, `SNOWCHAT_CALL_NOTIFY_COOLDOWN_SECONDS`).
  - Android Companion App notification requirements (`ttl: 0`, `priority: high`, dedicated `channel` or `alarm_stream`, `clickAction`) and iOS requirements (`interruption-level: time-sensitive`, `url`), plus caller device exclusion guidance.
- [ ] Create `design/agent.md` modeled on `airef/snow/snowstream/design/agent.md` with a concise architecture overview, repository directory map, port assignments, runtime topology, and links to `design/protocol.md` and `design/home-assistant.md`.
- [ ] Create `README.md` with a concise project summary, architecture highlights, local dev commands (`web-server` with `uv`, `expo` dev build), Docker deployment overview, and Home Assistant setup pointer.

## Verification Steps
- [ ] Verify all six files exist and are non-empty: `ls -la .gitignore .prettierrc README.md design/agent.md design/protocol.md design/home-assistant.md`.
- [ ] Verify `.prettierrc` is valid JSON: `python3 -c "import json; json.load(open('.prettierrc'))"`.
- [ ] Cross-check `design/protocol.md` and `design/home-assistant.md` against `airef/setup-prompt.txt` to confirm every message type, `.jsonl` field, port, deep link format, and Home Assistant notification field (`ttl: 0`, `priority: high`, channel/`alarm_stream`, `clickAction`, `url`) is explicitly documented.

## Acceptance Criteria
- Root config files and `design/` docs provide a single unambiguous source of truth for backend, Expo client, Home Assistant automation, and Docker deployment tasks.
