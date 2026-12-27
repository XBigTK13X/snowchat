# Task 03: Backend WebRTC Signaling and Home Assistant Webhook

## Goal
Extend `web-server/bin/server.py` with peer-to-peer WebRTC room signaling (room join/leave, SDP offer/answer relay, ICE candidate relay, media state updates, disconnect cleanup) and non-blocking Home Assistant call notification webhooks, plus provide a ready-to-use Home Assistant automation YAML template.

## Relevant Files
- Design references:
  - `design/protocol.md`
  - `design/home-assistant.md`
- Files to update/create:
  - `web-server/bin/server.py`
  - `home-assistant/call-notification-automation.yaml`
  - `web-server/bin/test/test_signaling.py`
  - `web-server/bin/test/test_webhook.py`

## Constraints & Edge Cases
- Keep `web-server/bin/server.py` compact and readable (target ~150-220 lines total; split a tiny helper module only if needed to keep readability sharp). Never touch or relay media bytes; relay JSON signaling messages only.
- Never add comments to Python code; never use single-character variable names; never use `pathlib` `/` operator.
- Room signaling edge cases:
  - Require client to have sent `hello` before `room_join` or signaling messages (otherwise return `error`).
  - Sanitize/validate `room_id` (non-empty trimmed string, safe characters such as `[a-zA-Z0-9_-]`, max length 64).
  - If a peer joins a new room while already in another room, cleanly remove them from the previous room and notify its remaining peers first.
  - Relay `signal_offer`, `signal_answer`, and `signal_ice` ONLY when both sender and `target_peer_id` are currently members of `room_id`; preserve `ice_restart` flag on `signal_offer`.
  - On `room_leave` or abrupt WebSocket disconnect, remove peer from any active room, delete the room if empty, send `peer_left` to remaining room members, and broadcast `rooms_update` to all connected clients.
- Home Assistant webhook edge cases:
  - Trigger only when `config.ha_webhook_url` is non-empty, the room transitions from `0` to `1` participant, `notify` is not explicitly `false`, and the room is not within `config.call_notify_cooldown_seconds` of its previous notification.
  - Dispatch asynchronously (`asyncio.create_task`) with a short timeout (e.g. `5.0s`) via `httpx.AsyncClient`.
  - Include `Authorization: Bearer <token>` header only when `config.ha_auth_token` is non-empty.
  - Network failures or non-2xx responses from Home Assistant must be logged and swallowed so they never disrupt call room joining.

## Implementation Steps
- [x] Update `web-server/bin/server.py` to implement room signaling:
  - `room_join`: validate `room_id`, move peer from any prior room, store peer media state (`audio`, `video`), reply with `room_joined` containing existing peers in the room, notify existing room peers with `peer_joined`, broadcast `rooms_update` to all connected clients, and schedule Home Assistant webhook if room was newly created.
  - `room_leave`: remove peer from room, notify remaining peers with `peer_left`, clean up empty room, broadcast `rooms_update`.
  - `signal_offer`, `signal_answer`, `signal_ice`: validate membership of sender and `target_peer_id` in `room_id`, forward payload with `from_peer_id` (and `ice_restart` for offers) to `target_peer_id`.
  - `media_state`: update peer's `audio`/`video` booleans and broadcast `peer_media_state` to other peers in the room.
  - Update `GET /api/rooms` and `GET /api/health` to reflect live active rooms and participant counts.
  - Wire disconnect handler so abrupt disconnects emit `peer_left` and `rooms_update`.
- [x] Implement Home Assistant webhook dispatch in `web-server/bin/server.py` (with per-room cooldown tracking):
  - Payload fields: `event` (`'call_started'`), `room_id`, `caller_id`, `caller_name`, `media`, `deep_link` (`f'{config.app_scheme}://join/{room_id}'`), `android_click_action` (`f'deep-link://{config.app_scheme}://join/{room_id}'`), `ios_url` (`f'deep-link://{config.app_scheme}://join/{room_id}'`), `timestamp` (ISO-8601 UTC).
- [x] Create `home-assistant/call-notification-automation.yaml` containing a complete Home Assistant automation template:
  - Webhook trigger (`allowed_methods: [POST]`, `local_only: true`).
  - Android Companion App notification action with `ttl: 0`, `priority: high`, `channel: snowchat_calls`, `importance: max`, optional `alarm_stream` alternative noted in documentation (`design/home-assistant.md`), and `clickAction: "{{ trigger.json.android_click_action }}"`.
  - iOS Companion App notification action with `push.interruption-level: time-sensitive` and `url: "{{ trigger.json.ios_url }}"`.
  - Example condition/choose block demonstrating how to skip notifying the caller's own device based on `trigger.json.caller_name`.
- [x] Create `web-server/bin/test/test_signaling.py` covering:
  - 3-peer room join sequence (`room_joined` peer list, `peer_joined` notifications, `rooms_update` broadcast, `GET /api/rooms`).
  - SDP `signal_offer` (including `ice_restart: true`), `signal_answer`, and `signal_ice` targeted relay between peers in the same room.
  - Rejection (`error`) when relaying to a peer not in the same room or with invalid `room_id`.
  - `media_state` update broadcast (`peer_media_state`) to room peers.
  - `room_leave` and abrupt WebSocket disconnect emitting `peer_left`, updating `rooms_update`, and deleting empty rooms.
- [x] Create `web-server/bin/test/test_webhook.py` (mocking `httpx.AsyncClient.post`) covering:
  - Webhook fires on first peer joining a room with exact expected JSON payload and optional Bearer token header.
  - Second peer joining the same active room does NOT fire a duplicate webhook.
  - Cooldown suppresses rapid re-trigger if room empties and immediately restarts within `call_notify_cooldown_seconds`.
  - `notify: false` suppresses webhook.
  - Webhook HTTP/network exception is handled gracefully without breaking `room_join`.

## Verification Steps
- [x] Run full backend test suite: `cd web-server && uv run pytest -v` and confirm every test in `test_chat.py`, `test_signaling.py`, and `test_webhook.py` passes.
- [x] Validate Home Assistant YAML parses cleanly (if PyYAML is installed, or via Python structural check): `cd web-server && uv run python -c "import pathlib; text = open('../home-assistant/call-notification-automation.yaml').read(); assert 'ttl: 0' in text and 'priority: high' in text and 'clickAction' in text and 'android_click_action' in text"`.
- [x] Inspect line count of `web-server/bin/server.py` (`wc -l web-server/bin/server.py`) and verify the server stays lean, cleanly structured, and free of comments or single-character variables.

## Acceptance Criteria
- Multi-peer WebRTC signaling, disconnect cleanup, and Home Assistant call-trigger webhooks work end-to-end and pass all automated tests.
- `home-assistant/call-notification-automation.yaml` provides a complete, valid notification automation template matching all brief requirements.
