# Task 05: Expo WebSocket Client, Contexts, and Deep Link Routing

## Goal
Implement the Expo client's networking and state management layer: a reconnecting WebSocket client (`ws-client.js`), deep-link parser (`deep-link.js`), `AppContextProvider` (server URL, display name, device ID, pending deep link handoff), and `ChatContextProvider` (persisted chat history, live chat messages, active room summaries), plus wire cold-start and warm-start deep link handling into `PageLoader`.

## Relevant Files
- Design reference:
  - `design/protocol.md`
  - `airef/snow/snowgroove/expo/src/app-context.js` (reference for `Snow.saveData`/`Snow.loadData` and context wiring)
- Files to create/update:
  - `expo/src/ws-client.js`
  - `expo/src/deep-link.js`
  - `expo/src/app-context.js`
  - `expo/src/chat-context.js`
  - `expo/src/index.js`
  - `expo/src/page/page-loader.js`
  - `expo/src/__tests__/deep-link.test.mjs`
  - `expo/src/__tests__/ws-client.test.mjs`
  - `expo/src/__tests__/chat-state.test.mjs`

## Constraints & Edge Cases
- Follow JS/React Native user coding rules strictly: no ending semicolons, no comments, no single-character variable names, no `StyleSheet`, plain style objects placed above components, `navPush` uses `{ func: false }` for immediate navigation.
- Deep link parsing (`expo/src/deep-link.js`) must handle:
  - `snowchat://join/<room-id>`
  - `snowchat://join/<room-id>?audio=1&video=0`
  - `deep-link://snowchat://join/<room-id>` (unwrap leading `deep-link://` if Android Companion App forwards it)
  - `com.simplepathstudios.snowchat://join/<room-id>`
  - Invalid/empty/malformed URLs must safely return `null` without throwing.
  - Sanitize `roomId` consistently with backend rules (`[a-zA-Z0-9_-]`, max 64 chars).
- WebSocket client (`expo/src/ws-client.js`) must:
  - Accept an injectable `WebSocketImpl` constructor (defaulting to global `WebSocket`) and timer hooks so unit tests run deterministically without real sockets.
  - Track connection state (`disconnected`, `connecting`, `connected`, `reconnecting`).
  - Automatically send `hello` (`{ type: 'hello', peer_id, display_name }`) immediately on socket open.
  - Periodically send `ping` keepalive (e.g. every 20s) while connected and stop timers on close/disconnect.
  - Reconnect with capped exponential backoff (e.g. 1s -> 2s -> 4s -> 8s -> max 15s) after unexpected close, and stop reconnecting on explicit `disconnect()`.
  - Dispatch parsed JSON messages to registered listeners by type or wildcard listener, ignoring malformed frames safely.
- Chat state (`expo/src/chat-context.js` + pure reducer helper exported for testing):
  - Hydrate messages from `welcome.history` and `chat_history` responses.
  - Append incoming `chat_message` events with deduplication by `message.id` and cap in-memory list (e.g. last 250 messages).
  - Track live `rooms` list from `welcome.rooms` and `rooms_update`.
  - Expose `sendMessage(text)` and `requestHistory(limit)`.
- Deep-link handoff in `app-context.js` / `page-loader.js`:
  - Listen to `Linking.getInitialURL()` on mount and `Linking.addEventListener('url', ...)`.
  - If the user already has `webApiUrl` and `displayName` loaded, immediately navigate to `routes.call` with `{ roomId, autoJoin: true, initialVideo, initialAudio }`.
  - If the user is not configured yet (on sign-in screen), store `pendingDeepLink` in `AppContext` and navigate automatically once `completeSignIn` succeeds, then clear `pendingDeepLink`.

## Implementation Steps
- [ ] Create `expo/src/deep-link.js` exporting `parseDeepLink(rawUrl)`.
- [ ] Create `expo/src/ws-client.js` exporting `SnowChatWsClient` with `connect()`, `disconnect()`, `send(payload)`, `subscribe(handler)`, `getStatus()`, automatic `hello`, `ping` heartbeat, and exponential backoff reconnect.
- [ ] Create `expo/src/chat-context.js` exporting pure helpers (`mergeChatHistory`, `appendChatMessage`), `ChatContextProvider`, and `useChatContext`.
- [ ] Create `expo/src/app-context.js` exporting `AppContextProvider` and `useAppContext`, persisting `webApiUrl`, `displayName`, `deviceId`, and `clientOptions` (`defaultVideo`, `defaultAudio`) via `Snow.saveData`/`Snow.loadData`, creating/managing the `SnowChatWsClient` instance, and managing `pendingDeepLink` + `Linking` listeners.
- [ ] Update `expo/src/index.js` and `expo/src/page/page-loader.js` to export and wrap `AppContextProvider` and `ChatContextProvider`.
- [ ] Create unit tests using `node:test` and `node:assert/strict`:
  - `expo/src/__tests__/deep-link.test.mjs`: tests all valid scheme variants, query flags, room ID sanitization, and invalid URLs.
  - `expo/src/__tests__/ws-client.test.mjs`: uses a mock WebSocket class to test connect + auto `hello`, message dispatch, `send` buffering/rejection when closed, exponential reconnect on unexpected close, and no reconnect after explicit `disconnect()`.
  - `expo/src/__tests__/chat-state.test.mjs`: tests history merge, message append, duplicate `id` suppression, and max list trimming.

## Verification Steps
- [ ] Run all Expo unit tests: `cd expo && npm test` and verify every test in `util.test.mjs`, `deep-link.test.mjs`, `ws-client.test.mjs`, and `chat-state.test.mjs` passes.
- [ ] Verify syntax of all modified/created JS files with Node/Babel check (`node --check` on pure ESM/CJS non-JSX files) and confirm zero `StyleSheet` references, zero ending semicolons, zero comments, and zero single-character variable names.

## Acceptance Criteria
- `ws-client.js`, `deep-link.js`, `app-context.js`, and `chat-context.js` cleanly manage WebSocket lifecycle, reconnects, chat history/live updates, room presence, and cold/warm deep links into call rooms, with all unit tests passing.
