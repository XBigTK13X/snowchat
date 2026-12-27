Read `airef/round-1/task/03-backend-webrtc-signaling-and-ha-webhook.md`, `design/protocol.md`, and `design/home-assistant.md` carefully, then execute every unchecked implementation and verification item.

Requirements:
- Extend `web-server/bin/server.py` with WebSocket room signaling, disconnect cleanup, and non-blocking Home Assistant call webhooks with cooldown handling.
- Create `home-assistant/call-notification-automation.yaml` and backend test suites `test_signaling.py` and `test_webhook.py`.
- Keep the server lean and follow all coding constraints (no comments, no single-character variable names, no `pathlib` `/` operator).
- Run every test and verification step listed in the task file, fixing any failures until all pass.
- Update `airef/round-1/task/03-backend-webrtc-signaling-and-ha-webhook.md` to mark every completed item with `- [x]` before finishing.
