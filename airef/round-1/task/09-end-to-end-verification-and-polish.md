# Task 09: End-to-End Verification and Compliance Audit

## Goal
Add a full end-to-end integration test exercising the real server + chat persistence + multi-peer WebRTC signaling + ICE restart + Home Assistant webhook flow, run every backend and frontend test suite, audit the entire repository against all architectural and coding constraints, and synchronize docs if anything changed.

## Relevant Files
- Files to create/update:
  - `web-server/bin/test/test_e2e_flow.py`
  - `README.md` (update only if any paths/commands drifted)
  - `design/agent.md` (update only if any paths/commands drifted)
- All source directories to audit:
  - `web-server/`
  - `expo/src/`
  - `expo/app.json`
  - `docker/`
  - `script/`
  - `home-assistant/`
  - `Dockerfile`

## Constraints & Edge Cases
- All tests must finish well under the 5-minute runtime limit (target < 15 seconds total).
- Never modify anything under `airef/snow/` (read-only reference repos).
- Fix any failing test, broken import, or style/constraint violation found during the audit before checking off items.

## Implementation Steps
- [x] Create `web-server/bin/test/test_e2e_flow.py` testing the complete household workflow in one end-to-end scenario:
  - Client A and Client B connect over WebSocket and exchange `hello`/`welcome`.
  - Client A sends a family chat message; Client B receives `chat_message` live; verify the message is persisted as valid JSONL on disk and returned by `GET /api/chat/history`.
  - Client A joins call room `family-room` (`audio: true, video: true`); verify Home Assistant webhook POST is dispatched with `deep_link: "snowchat://join/family-room"`, `android_click_action`, `ios_url`, and `caller_name`.
  - Client B sees `rooms_update` with `family-room` active, joins `family-room`, receives `room_joined` listing Client A, and Client A receives `peer_joined` for Client B (no duplicate HA webhook fired).
  - Client B sends `signal_offer` -> Client A receives it and replies `signal_answer` -> both exchange `signal_ice`.
  - Simulate a VPN handoff: Client B sends `signal_offer` with `ice_restart: true` -> Client A receives `ice_restart: true` and replies `signal_answer`.
  - Client A toggles camera off (`media_state`) -> Client B receives `peer_media_state`.
  - Client A leaves (`room_leave`) -> Client B receives `peer_left`; Client B disconnects -> `GET /api/rooms` returns empty list `[]`.
- [x] Run the entire backend test suite (`cd web-server && uv run pytest -v`) and fix any failures.
- [x] Run the entire frontend unit test suite (`cd expo && npm test`) and fix any failures.
- [x] Audit the codebase for strict compliance with all brief and coding guidelines:
  - Zero STUN/TURN or cloud chat/push dependencies (`stun:`, `turn:`, `fcm`, `apns`, `sentryUrl` non-null).
  - Server stays lightweight (~150-250 LOC core server logic, no DB/RabbitMQ/SFU).
  - No `StyleSheet` usage in `expo/src/`.
  - No ending semicolons in JS files under `expo/src/`.
  - No comments in newly created source files (`web-server/`, `expo/src/`).
  - No single-character variable names in Python/JS source files.
  - No `pathlib` `/` operator in Python source files.
  - No bash `${VAR:-default}` parameter expansion defaults in `docker/` or `script/`.
  - Every file in `web-server/` and `expo/src/` is under ~400 lines.
- [x] Verify `README.md` and `design/agent.md` accurately reflect all final file paths, ports (`10073`/`10074`/`10075`), environment variables, and test commands; update if anything drifted.

## Verification Steps
- [x] Run backend tests: `cd web-server && uv run pytest -v` (all tests pass).
- [x] Run frontend tests: `cd expo && npm test` (all tests pass).
- [x] Run shell script syntax checks: `bash -n docker/nginx.sh docker/snowchat-server.sh script/dev-first-setup.sh script/dev-run-server.sh`.
- [x] Run an automated Python audit script checking: no STUN/TURN URLs, no `StyleSheet` in `expo/src/`, no ending semicolons in `expo/src/**/*.js`, no `${VAR:-...}` in `docker/`/`script/`, valid JSON in `expo/*.json` and `.prettierrc`, and `web-server/bin/server.py` line count.
- [x] Confirm `airef/snow/` has zero modifications.

## Acceptance Criteria
- All backend, frontend, and end-to-end integration tests pass cleanly.
- Every architectural requirement from the brief and every user coding rule is verified with zero outstanding violations.
