# Task 03: Backend WebRTC Signaling

## Goal
Extend `web-server/bin/server.py` with peer-to-peer WebRTC room signaling (room join/leave, SDP offer/answer relay, ICE candidate relay, media state updates, disconnect cleanup).

## Relevant Files
- Design references:
  - `design/protocol.md`
- Files to update/create:
  - `web-server/bin/server.py`
  - `web-server/bin/test/test_signaling.py`

## Constraints & Edge Cases
- Keep `web-server/bin/server.py` compact and readable (target ~150-220 lines total; split a tiny helper module only if needed to keep readability sharp). Never touch or relay media bytes; relay JSON signaling messages only.
- Never add comments to Python code; never use single-character variable names; never use `pathlib` `/` operator.
- Room signaling edge cases:
  - Require client to have sent `hello` before `room_join` or signaling messages (otherwise return `error`).
  - Sanitize/validate `room_id` (non-empty trimmed string, safe characters such as `[a-zA-Z0-9_-]`, max length 64).
  - If a peer joins a new room while already in another room, cleanly remove them from the previous room and notify its remaining peers first.
  - Relay `signal_offer`, `signal_answer`, and `signal_ice` ONLY when both sender and `target_peer_id` are currently members of `room_id`; preserve `ice_restart` flag on `signal_offer`.
  - On `room_leave` or abrupt WebSocket disconnect, remove peer from any active room, delete the room if empty, send `peer_left` to remaining room members, and broadcast `rooms_update` to all connected clients.

## Implementation Steps
- [x] Update `web-server/bin/server.py` to implement room signaling:
  - `room_join`: validate `room_id`, move peer from any prior room, store peer media state (`audio`, `video`), reply with `room_joined` containing existing peers in the room, notify existing room peers with `peer_joined`, and broadcast `rooms_update` to all connected clients.
  - `room_leave`: remove peer from room, notify remaining peers with `peer_left`, clean up empty room, broadcast `rooms_update`.
  - `signal_offer`, `signal_answer`, `signal_ice`: validate membership of sender and `target_peer_id` in `room_id`, forward payload with `from_peer_id` (and `ice_restart` for offers) to `target_peer_id`.
  - `media_state`: update peer's `audio`/`video` booleans and broadcast `peer_media_state` to other peers in the room.
  - Update `GET /api/rooms` and `GET /api/health` to reflect live active rooms and participant counts.
  - Wire disconnect handler so abrupt disconnects emit `peer_left` and `rooms_update`.
- [x] Create `web-server/bin/test/test_signaling.py` covering:
  - 3-peer room join sequence (`room_joined` peer list, `peer_joined` notifications, `rooms_update` broadcast, `GET /api/rooms`).
  - SDP `signal_offer` (including `ice_restart: true`), `signal_answer`, and `signal_ice` targeted relay between peers in the same room.
  - Rejection (`error`) when relaying to a peer not in the same room or with invalid `room_id`.
  - `media_state` update broadcast (`peer_media_state`) to room peers.
  - `room_leave` and abrupt WebSocket disconnect emitting `peer_left`, updating `rooms_update`, and deleting empty rooms.

## Verification Steps
- [x] Run full backend test suite: `cd web-server && uv run pytest -v` and confirm every test in `test_chat.py` and `test_signaling.py` passes.
- [x] Inspect line count of `web-server/bin/server.py` (`wc -l web-server/bin/server.py`) and verify the server stays lean, cleanly structured, and free of comments or single-character variables.

## Acceptance Criteria
- Multi-peer WebRTC signaling and disconnect cleanup work end-to-end and pass all automated tests.
