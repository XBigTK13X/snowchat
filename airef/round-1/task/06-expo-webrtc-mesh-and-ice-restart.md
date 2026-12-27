# Task 06: Expo WebRTC Peer-to-Peer Mesh and ICE Restart

## Goal
Implement the peer-to-peer WebRTC media and signaling engine (`peer-mesh.js`, platform-split native/web media adapters, and `call-context.js`) supporting 4-6 concurrent household participants over LAN/VPN with zero STUN/TURN servers and automatic ICE restart recovery on `disconnected` and `failed` states.

## Relevant Files
- Design reference:
  - `design/protocol.md`
  - `expo/src/ws-client.js`
  - `expo/src/app-context.js`
- Files to create/update:
  - `expo/src/webrtc/media-adapter.native.js`
  - `expo/src/webrtc/media-adapter.web.js`
  - `expo/src/webrtc/peer-mesh.js`
  - `expo/src/call-context.js`
  - `expo/src/index.js`
  - `expo/src/page/page-loader.js`
  - `expo/src/__tests__/peer-mesh.test.mjs`

## Constraints & Edge Cases
- Strictly zero STUN/TURN servers: configure every `RTCPeerConnection` with `{ iceServers: [] }`.
- Follow JS/React Native user coding rules strictly: no ending semicolons, no comments, no single-character variable names, no `StyleSheet`, plain style objects placed above components.
- Platform split:
  - `expo/src/webrtc/media-adapter.native.js` imports `{ RTCPeerConnection, RTCSessionDescription, RTCIceCandidate, mediaDevices, RTCView }` from `react-native-webrtc`, exports `getWebRtcRuntime()`, `acquireLocalStream({ audio, video })`, `switchLocalCamera(localStream)`, `stopLocalStream(localStream)`, and `VideoStreamView` (rendering `<RTCView streamURL={stream.toURL()} ... />`).
  - `expo/src/webrtc/media-adapter.web.js` uses `globalThis.RTCPeerConnection`, `globalThis.RTCSessionDescription`, `globalThis.RTCIceCandidate`, `navigator.mediaDevices.getUserMedia`, and renders an HTML `<video autoPlay playsInline muted={muted} />` bound via `ref.current.srcObject = stream`.
- Peer-to-peer mesh (`expo/src/webrtc/peer-mesh.js`) must be pure JS with dependency injection for `webrtcRuntime` (`RTCPeerConnection`, `RTCSessionDescription`, `RTCIceCandidate`) and `sendSignal` so it can be thoroughly unit tested in Node without native bindings.
- Mesh negotiation & glare handling:
  - Deterministic polite/impolite role: `isPolite = localPeerId < remotePeerId`.
  - Track `makingOffer` and `ignoreOffer` per peer connection.
  - Attach all local stream tracks to each newly created `RTCPeerConnection`.
  - Buffer early remote ICE candidates until `remoteDescription` is set, then flush them in order.
  - On receiving `signal_offer`: handle glare cleanly (if impolite and offer collision occurs, ignore; if polite, rollback/accept remote offer, create answer, send `signal_answer`).
  - On receiving `signal_answer`: apply remote description and flush queued ICE candidates.
  - On receiving `signal_ice`: add candidate or queue until remote description exists.
- Automatic ICE restart resilience for VPN/cellular handoffs:
  - Listen to `oniceconnectionstatechange` (and `onconnectionstatechange` as fallback).
  - When a peer enters `'disconnected'`, start a short grace timer (e.g. 2500 ms); if still `'disconnected'` when timer fires, trigger ICE restart. If it returns to `'connected'` or `'completed'`, cancel the grace timer and reset retry count.
  - When a peer enters `'failed'`, immediately trigger ICE restart (with exponential backoff between retries, capped at e.g. 5 attempts).
  - ICE restart creates a new offer with `{ iceRestart: true }`, sets local description, and sends `signal_offer` with `ice_restart: true` (also calls `peerConnection.restartIce()` if available).
  - Cleanly clear all pending timers and close all `RTCPeerConnection` instances when a peer leaves or `destroy()` is called.
- `expo/src/call-context.js` must:
  - Expose `activeRoomId`, `localStream`, `remotePeers` (array/map with `peerId`, `displayName`, `stream`, `audio`, `video`, `iceState`), `audioEnabled`, `videoEnabled`, `callStatus` (`idle`, `joining`, `in_call`, `reconnecting`), `callError`, `joinRoom(roomId, options)`, `leaveRoom()`, `toggleAudio()`, `toggleVideo()`, `switchCamera()`.
  - Automatically re-join the active call room if the WebSocket drops and reconnects while `activeRoomId` is set (passing `notify: false` so family members are not re-rung on a VPN blip!).
  - Clean up local media tracks and peer connections on `leaveRoom()` and unmount.

## Implementation Steps
- [x] Create `expo/src/webrtc/media-adapter.native.js` and `expo/src/webrtc/media-adapter.web.js` exposing identical exports (`getWebRtcRuntime`, `acquireLocalStream`, `switchLocalCamera`, `stopLocalStream`, `VideoStreamView`).
- [x] Create `expo/src/webrtc/peer-mesh.js` exporting `PeerMeshManager` with `iceServers: []`, Perfect Negotiation offer/answer/ICE candidate queuing, `addPeer(peerInfo, shouldInitiateOffer)`, `removePeer(peerId)`, `handleSignal(message)`, `triggerIceRestart(peerId)`, `setLocalTrackEnabled(kind, enabled)`, and `destroy()`.
- [x] Create `expo/src/call-context.js` exporting `CallContextProvider` and `useCallContext`, subscribing to WebSocket room/signaling events (`room_joined`, `peer_joined`, `peer_left`, `signal_offer`, `signal_answer`, `signal_ice`, `peer_media_state`, `welcome` reconnect recovery) and coordinating `PeerMeshManager`.
- [x] Update `expo/src/index.js` and `expo/src/page/page-loader.js` to export and wrap `CallContextProvider` inside `ChatContextProvider`.
- [x] Create `expo/src/__tests__/peer-mesh.test.mjs` with a lightweight mock `RTCPeerConnection` testing:
  - Every `RTCPeerConnection` is constructed with `{ iceServers: [] }` (no STUN/TURN).
  - 3-peer mesh setup: offers, answers, and ICE candidates are relayed cleanly between all peer pairs.
  - Early ICE candidates received before `remoteDescription` are queued and applied once the remote description is set.
  - Offer glare collision is resolved via polite/impolite `peer_id` comparison without crashing.
  - Peer `iceConnectionState` transitioning to `'disconnected'` schedules an ICE restart offer (`ice_restart: true`), and returning to `'connected'` cancels pending restart timers.
  - Peer `iceConnectionState` transitioning to `'failed'` immediately triggers an ICE restart offer (`ice_restart: true`) with retry guard.
  - `removePeer` and `destroy` close all connections and cancel all timers without leaking handles.

## Verification Steps
- [x] Run all Expo unit tests: `cd expo && npm test` and verify `peer-mesh.test.mjs` and all prior tests pass with zero open handles/hanging timers.
- [x] Verify zero STUN/TURN URLs exist anywhere in `expo/src/`: `grep -rn "stun:\|turn:" expo/src/ && exit 1 || echo "No STUN/TURN OK"`.
- [x] Verify all created/updated files under `expo/src/` follow user coding rules (no comments, no ending semicolons, no `StyleSheet`, no single-character variable names).

## Acceptance Criteria
- Peer-to-peer WebRTC mesh supports multi-participant LAN/VPN audio/video sessions with zero STUN/TURN config, resilient automatic ICE restart on `disconnected`/`failed`, platform-safe native/web adapters, and passing unit tests.
