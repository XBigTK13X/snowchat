# snowchat

Snowchat is a planned self-hosted, LAN-first family voice, video, and persistent text chat app built with Expo and `@snowsuite/expo-snowui`. It uses direct WebRTC mesh for media, a small FastAPI WebSocket service for signaling and chat, JSONL storage, and optional Home Assistant call alerts. No STUN/TURN, cloud chat service, external database, or media server is required.

## Local development

The client and server are planned in subsequent tasks and are not yet present. Once scaffolded, start the backend with:

```bash
cd web-server
uv sync
uv run uvicorn bin.server:app --host 0.0.0.0 --port 10073 --reload
```

Create a native Expo development build to use `react-native-webrtc`, rather than Expo Go:

```bash
cd expo
npx yarn install
npx expo run:android
npx expo start --dev-client
```

## Deployment

The planned Docker image runs FastAPI on `10073`, nginx on `10074` for the web frontend and `/api` and `/ws` proxy, and supervisord on `10075`. Persist `/app/.snowchat` with a volume. See the [architecture](design/agent.md), [protocol](design/protocol.md), and [Home Assistant setup](design/home-assistant.md).
