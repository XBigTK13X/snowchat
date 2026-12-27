# Snowchat architecture overview

Snowchat is a self-hosted LAN-first family voice, video, and persistent text chat app. Expo and `@snowsuite/expo-snowui` provide the client shell; native dev builds use `react-native-webrtc`. Direct WebRTC mesh carries media over LAN or bidirectional VPN, with no STUN, TURN, SFU, MCU, or external media server. A small FastAPI service handles chat, presence, and signaling, and appends chat records to a flat JSONL file. Home Assistant optionally delivers incoming call alerts while the app sleeps.

## Planned repository layout

- `web-server/`: Python 3.12+ FastAPI backend, configuration, tests, and JSONL persistence.
- `expo/`: Expo client for native and web, with audio/camera permissions, deep linking, and platform WebRTC adapters.
- `docker/`: nginx, supervisord, and server runtime configuration.
- `script/`: development setup and server launch scripts.
- `home-assistant/`: webhook notification automation template.
- `design/`: architecture and integration contracts.
- `airef/`: planning and read-only reference material.

## Runtime topology

- `10073`: FastAPI HTTP and WebSocket backend.
- `10074`: nginx frontend, reverse proxying `/api` and `/ws` to the backend.
- `10075`: supervisord HTTP interface.

A container runs nginx and the backend under supervisord, serving the built Expo web app and persisting `/app/.snowchat` as a volume. Mobile and web clients connect to the API and exchange media directly. No external database, third-party chat service, or app-level APNs/FCM integration is required. The core server target is approximately 150 to 200 lines. The app slug and URL scheme are `snowchat`; the package and bundle ID are `com.simplepathstudios.snowchat`.

[Protocol](protocol.md) defines message formats, lifecycle, and deep links. [Home Assistant](home-assistant.md) defines webhook and notification integration.
