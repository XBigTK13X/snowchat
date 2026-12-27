# Task 07: Expo Chat, Rooms, Call, and Sign-In UI Screens

## Goal
Build the complete `@snowsuite/expo-snowui` user interface for `snowchat`: sign-in/server setup, shared navigation header with live active-call banner, persistent group chat screen, call rooms launcher, active voice/video call screen with controls and ICE status indicators, and options screen.

## Relevant Files
- Reference files (read-only):
  - `airef/snow/snowgroove/expo/src/page/sign-in.js`
  - `airef/snow/snowgroove/expo/src/page/auth/auth-page-loader.js`
  - `airef/snow/expo-snowui/src/index.tsx`
  - `design/protocol.md`
- Files to create/update:
  - `expo/src/comp/chat-message-list.js`
  - `expo/src/comp/call-tile.js`
  - `expo/src/comp/call-controls.js`
  - `expo/src/page/sign-in.js`
  - `expo/src/page/auth/auth-page-loader.js`
  - `expo/src/page/auth/wrap/chat.js`
  - `expo/src/page/auth/wrap/rooms.js`
  - `expo/src/page/auth/wrap/call.js`
  - `expo/src/page/auth/wrap/options.js`
  - `expo/src/common.js`

## Constraints & Edge Cases
- Follow `@snowsuite` and user coding rules strictly:
  - Never use `StyleSheet` (`StyleSheet.create`); use plain JS style objects placed **above** the component that uses them.
  - Never add ending semicolons in JS files.
  - Never add comments to new code.
  - Never use single-character variable names (`ii` for loop indices).
  - Keep every file under ~400 lines by splitting reusable components cleanly into `expo/src/comp/`.
  - Remember `navPush({ path, params })` returns a higher-order function by default; pass `{ path, params, func: false }` when calling imperatively inside callbacks or `useEffect`.
- UX & Mobile/LAN behavior:
  - **Sign-In (`sign-in.js`)**: lets the user enter their display name (e.g. family member name), choose `Beast`, `Vondoom`, or enter a custom LAN/VPN server URL, and tap `Connect`. Automatically redirects to `routes.chat` (or `pendingDeepLink` call room) once signed in.
  - **Header (`auth-page-loader.js`)**: compact SnowUI navigation bar (`Chat`, `Rooms`, `Options`, `Sign Out`), connection status badge (`Connected`, `Reconnecting...`, `Offline`), and when an active call room exists (and user is not currently on `routes.call`), displays a prominent clickable active-call banner (e.g. `Active call in <roomId> (N) - Tap to Join`) that navigates straight into `routes.call` with `{ roomId, autoJoin: true }`.
  - **Chat (`chat.js` + `chat-message-list.js`)**:
    - Shows scrollable message list of recent history + live messages, auto-scrolling to bottom when new messages arrive.
    - Displays sender name, formatted time, and message text; visually differentiates own messages from other family members' messages.
    - Includes a clean message composer (`TextInput` or `SnowInput` inside a `KeyboardAvoidingView` for mobile keyboard UX) + `Send` button, plus quick `Voice Call` and `Video Call` buttons to start/join the default `family-room` immediately.
  - **Rooms (`rooms.js`)**:
    - Displays active rooms with live participant names and a `Join` button for each.
    - Provides preset quick-call rooms (`family-room`, `living-room`) and a custom room name input with `Start Voice Call` and `Start Video Call` buttons.
  - **Call (`call.js` + `call-tile.js` + `call-controls.js`)**:
    - Calls `useKeepAwake()` while mounted in an active call so phone screen does not sleep mid-call.
    - Reads `currentRoute.routeParams` (`roomId`, `autoJoin`, `initialAudio`, `initialVideo`) and auto-joins the room on mount (ideal for deep-link arrival from Home Assistant notifications!).
    - Renders a responsive grid of participant tiles: remote peers + local self preview using `VideoStreamView` when video is enabled, or a clean avatar/initials + name tile when audio-only or camera is off.
    - Shows per-peer ICE status indicator (`Connecting...`, `Reconnecting...`, `Muted`) so VPN/walk handoffs are transparent to the user.
    - Renders bottom `CallControls`: `Mute`/`Unmute`, `Video On`/`Video Off`, `Flip Camera`, and `Hang Up` (calls `leaveRoom()` and navigates back to `routes.chat`).
    - Leaves the room cleanly if the user navigates away or presses Hang Up.
  - **Options (`options.js`)**:
    - Update display name, toggle default join with camera on/off, view/change server URL, inspect device ID / connection status / app version, and sign out.

## Implementation Steps
- [x] Create `expo/src/comp/chat-message-list.js` rendering chat history and live messages with sender header, timestamp, own-message highlight, empty state, and auto-scroll on new messages.
- [x] Create `expo/src/comp/call-tile.js` rendering a participant's video stream (`VideoStreamView` imported from `../webrtc/media-adapter`) or audio-only fallback badge with display name, muted indicator, and ICE connection state badge.
- [x] Create `expo/src/comp/call-controls.js` rendering Mute/Unmute, Camera On/Off, Flip Camera, and Hang Up buttons using SnowUI components and plain style objects.
- [x] Implement `expo/src/page/sign-in.js` with display name input, `Beast` / `Vondoom` server preset buttons, custom server URL input, validation feedback, and auto-redirect when authenticated.
- [x] Update `expo/src/page/auth/auth-page-loader.js` with SnowUI nav header, connection indicator, active-call join banner, and route guard redirecting unauthenticated users to `routes.signIn`.
- [x] Implement `expo/src/page/auth/wrap/chat.js`, `expo/src/page/auth/wrap/rooms.js`, `expo/src/page/auth/wrap/call.js`, and `expo/src/page/auth/wrap/options.js`.
- [x] Update `expo/src/common.js` to export any shared React Native primitives (`FlatList`, `KeyboardAvoidingView`, `TextInput`, etc.) needed by pages and components.

## Verification Steps
- [x] Run Expo unit tests: `cd expo && npm test` and verify all tests pass.
- [x] Verify every JS file under `expo/src/` has valid JSX/JS syntax and obeys style constraints:
  - Check no `StyleSheet` usage: `grep -rn "StyleSheet" expo/src/ && exit 1 || echo "No StyleSheet OK"`.
  - Check no ending semicolons in `expo/src/` JS files: `python3 -c "import glob; bad = [f'{path}:{idx}' for path in glob.glob('expo/src/**/*.js', recursive=True) for idx, line in enumerate(open(path), 1) if line.rstrip().endswith(';')]; assert not bad, bad; print('No semicolons OK')"`.
  - Check no file in `expo/src/` exceeds 400 lines: `python3 -c "import glob; big = [(path, sum(1 for _ in open(path))) for path in glob.glob('expo/src/**/*.js', recursive=True) if sum(1 for _ in open(path)) > 400]; assert not big, big; print('Line limits OK')"`.
- [x] If `expo/node_modules` is installed (or installable in the environment), run `cd expo && npx expo export --platform web` to verify the web bundle compiles with zero bundler/import errors; if offline without `node_modules`, verify all relative imports and exports resolve cleanly via a Python/Node import-graph verification script.

  - Expo dependencies were unavailable offline. The fallback parsed 32 JS/JSX source and test files and verified 81 local and SnowUI reference imports and re-exports for web, Android, and iOS.

## Acceptance Criteria
- All `snowchat` UI screens and reusable components are implemented in idiomatic SnowUI style, support deep-link auto-join into calls, show live active-call banners, handle mobile keyboard chat UX, and pass all syntax, style, and unit/bundle checks.
