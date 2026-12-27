# Snowchat protocol

This document is the contract for the server and clients. JSON objects use UTF-8 and snake_case keys. WebSocket frames contain one JSON object with a `type` string. Required fields are shown below; optional fields are identified explicitly. Clients must ignore unknown fields and handle `error` responses. IDs are strings. Timestamps are ISO-8601 UTC strings ending in `Z`.

## Identity and persistence

A client supplies a non-empty, stable `peer_id` and `display_name` in `hello`. A peer ID identifies one connected device; reject a duplicate active ID instead of silently replacing another connection. The server assigns each chat message a unique `id` and its current timestamp, and takes sender identity from the connection, not from the message. Each line of `.snowchat/chat.jsonl` is one JSON object:

```json
{"id":"message-id","sender_id":"device-id","sender_name":"Alex","text":"Hello","timestamp":"2026-01-01T12:00:00Z"}
```

Append and flush each record under a lock before broadcasting. Trim text, reject empty text and text longer than 4000 characters, and do not persist rejected messages. History reads skip malformed or truncated lines and return valid records oldest first. A missing file yields an empty list. Default history limit is 100, clamped to 1 through 500. History is global, not per room.

## HTTP

The backend listens on port `11063`; nginx listens on `11064` and proxies `/api` and `/ws` to it. Supervisord listens on `11065`.

- `GET /api/health` returns `{"status":"ok","version":"0.1.0","room_count":0,"participant_count":0}` with live counts.
- `GET /api/chat/history?limit=100` returns `{"messages":[...]}` containing message records. `limit` is optional and clamped as above.
- `GET /api/rooms` returns `{"rooms":[...]}` with active room summaries. A summary is `{"room_id":"family","participant_count":2}`. Summaries may also include a `participant_names` array with the display name of each participant. Empty rooms are omitted.

## WebSocket

Connect to `/ws`, or through nginx at the same path. Send `hello` before any other message. The server returns `welcome` with recent history and active room summaries. The following fields describe each direction; `message`, `history`, `messages`, `rooms`, `peers`, `media`, `description`, and `candidate` are JSON values as defined here.

- Client to server `hello`: `{"type":"hello","peer_id":"device-id","display_name":"Alex"}`.
- Server to client `welcome`: `{"type":"welcome","peer_id":"device-id","history":[],"rooms":[]}`.
- Client to server `chat_send`: `{"type":"chat_send","text":"Hello"}`.
- Server to all connected clients `chat_message`: `{"type":"chat_message","message":{...}}`, where `message` is the persisted record.
- Client to server `chat_history`: `{"type":"chat_history","limit":100}`; `limit` is optional. Server to requester: `{"type":"chat_history","messages":[...]}`.
- Client to server `room_join`: `{"type":"room_join","room_id":"family","media":{"audio":true,"video":false},"notify":true}`. `notify` is optional and defaults to true. Both media booleans are required.
- Server to joining client `room_joined`: `{"type":"room_joined","room_id":"family","peers":[...]}`. Each existing peer is `{"peer_id":"device-id","display_name":"Alex","media":{"audio":true,"video":false}}`.
- Server to existing room members `peer_joined`: `{"type":"peer_joined","room_id":"family","peer":{"peer_id":"device-id","display_name":"Alex","media":{"audio":true,"video":false}}}`.
- Client to server `room_leave`: `{"type":"room_leave","room_id":"family"}`.
- Server to remaining room members `peer_left`: `{"type":"peer_left","room_id":"family","peer_id":"device-id"}`.
- Server to all connected clients `rooms_update`: `{"type":"rooms_update","rooms":[...]}`.
- Client to server `signal_offer`: `{"type":"signal_offer","room_id":"family","target_peer_id":"other-id","description":{"type":"offer","sdp":"..."},"ice_restart":false}`. `ice_restart` is optional and defaults to false. Server relays the same fields except `target_peer_id` is replaced by `from_peer_id`.
- Client to server `signal_answer`: `{"type":"signal_answer","room_id":"family","target_peer_id":"other-id","description":{"type":"answer","sdp":"..."}}`. Server replaces `target_peer_id` with `from_peer_id` when relaying.
- Client to server `signal_ice`: `{"type":"signal_ice","room_id":"family","target_peer_id":"other-id","candidate":{"candidate":"...","sdpMid":"0","sdpMLineIndex":0}}`. Server replaces `target_peer_id` with `from_peer_id` when relaying. The candidate is the WebRTC ICE candidate JSON object; `null` denotes end of candidates.
- Client to server `media_state`: `{"type":"media_state","room_id":"family","media":{"audio":true,"video":false}}`.
- Server to other room members `peer_media_state`: `{"type":"peer_media_state","room_id":"family","peer_id":"device-id","media":{"audio":true,"video":false}}`.
- Client to server `ping`: `{"type":"ping"}`. Server to requester `pong`: `{"type":"pong"}`.
- Server to requester `error`: `{"type":"error","code":"invalid_message","message":"Explanation"}`. Invalid JSON, unknown types, invalid fields, duplicate IDs, and unauthorized room operations produce an error without changing state.

Room IDs match `[a-zA-Z0-9_-]{1,64}` after trimming. One peer may occupy at most one room; joining another leaves the previous room first. Joining the current room is idempotent and does not notify again. On leave or disconnect, remove the peer, notify remaining peers, delete empty rooms, and broadcast updated room summaries. Relay signaling only when sender and target are both in the specified room. Media state is advisory and reflects enabled local tracks. Reconnect with the same identity and rejoin with `notify: false`.

## Media negotiation

Use direct peer-to-peer WebRTC mesh for approximately 4 to 6 participants. Each pair has one `RTCPeerConnection` configured with `iceServers: []`; LAN or bidirectional VPN host routes must permit direct traffic. The server relays signaling only and never media. The joining peer initiates offers to existing peers; both sides use Perfect Negotiation, with `isPolite = localPeerId < remotePeerId` using lexicographic ID comparison. Track offer creation and ignore colliding offers on the impolite peer; the polite peer rolls back and accepts a collision. Queue ICE candidates until the remote description is set, then apply in order.

On ICE `disconnected`, wait a 2500 ms grace period and restart if still disconnected. On `failed`, initiate a restart immediately. Retry with exponential backoff, capped at five attempts, and reset retries on `connected` or `completed`. Restart with a new offer using `iceRestart: true`, flag it `ice_restart: true`, and call `restartIce()` when available. Cancel timers and close connections when peers leave.

## Deep links

The canonical URL is `snowchat://join/<room-id>`, optionally `snowchat://join/<room-id>?audio=1&video=0`, where each flag is `1` or `0` and omitted flags use client defaults. Validate the room ID as above. Accept `com.simplepathstudios.snowchat://join/<room-id>` for native compatibility and defensively unwrap a leading `deep-link://` from `deep-link://snowchat://join/<room-id>`. Reject malformed or unsupported links without throwing. On cold or warm launch, join after user configuration is available.
