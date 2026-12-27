Read `airef/round-1/task/06-expo-webrtc-mesh-and-ice-restart.md` and `design/protocol.md` carefully, then execute every unchecked implementation and verification item.

Requirements:
- Implement platform-split WebRTC adapters (`media-adapter.native.js` and `media-adapter.web.js`), `expo/src/webrtc/peer-mesh.js` (P2P mesh with `{ iceServers: [] }`, Perfect Negotiation glare handling, and automatic ICE restart on `disconnected`/`failed`), and `expo/src/call-context.js`.
- Wire `CallContextProvider` into `expo/src/index.js` and `expo/src/page/page-loader.js`, and write comprehensive unit tests in `expo/src/__tests__/peer-mesh.test.mjs`.
- Follow all JS/React Native coding constraints (no ending semicolons, no `StyleSheet`, plain style objects above components, no comments, no single-character variable names, zero STUN/TURN servers).
- Run all test and verification steps listed in the task file, fixing any failures until all pass.
- Update `airef/round-1/task/06-expo-webrtc-mesh-and-ice-restart.md` to mark every completed item with `- [x]` before finishing.
