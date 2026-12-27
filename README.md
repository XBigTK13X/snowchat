# snowchat

Snowchat is a self-hosted, LAN-first family voice, video, and persistent text chat app built with Expo and `@snowsuite/expo-snowui`. It uses direct WebRTC mesh for media, a small FastAPI WebSocket service for signaling and chat, JSONL storage, and optional Home Assistant call alerts. No STUN/TURN, cloud chat service, external database, or media server is required.

## Local development

From the repository root, install dependencies and start the backend:

```bash
./script/dev-first-setup.sh
./script/dev-run-server.sh
```

Create a native Expo development build to use `react-native-webrtc`:

```bash
cd expo
npx expo run:android
npx expo start --dev-client
```

## Tests

From the repository root, run the backend and frontend suites:

```bash
(cd web-server && uv run pytest -v)
(cd expo && npm test)
```

## Deployment

Export the Expo web bundle to `expo/dist` before building the image:

```bash
(cd expo && npm run export:web)
docker build -t snowchat .
```

The image runs FastAPI on `13063`, nginx on `13064` for the web frontend and `/api` and `/ws` proxy, and supervisord on `13065`. Persist `/app/.snowchat` with a volume. Browser camera and microphone capture require HTTPS or localhost. See the [architecture and environment variables](design/agent.md), [protocol](design/protocol.md), and [Home Assistant setup](design/home-assistant.md).
