# Task 04: Expo App Skeleton and Native Config

## Goal
Scaffold the `expo/` client application following `@snowsuite/expo-snowui` and `snowgroove`/`snowstream` conventions, including native Expo plugin configuration for `react-native-webrtc`, deep linking (`snowchat://join/<room-id>`), Android/iOS camera and microphone permissions, EAS build profiles, and the core app shell and route registry.

## Relevant Files
- Reference files (read-only):
  - `airef/snow/snowgroove/expo/package.json`
  - `airef/snow/snowgroove/expo/app.json`
  - `airef/snow/snowgroove/expo/eas.json`
  - `airef/snow/snowgroove/expo/babel.config.js`
  - `airef/snow/snowgroove/expo/metro.config.js`
  - `airef/snow/snowgroove/expo/tsconfig.json`
  - `airef/snow/snowgroove/expo/src/jsconfig.json`
  - `airef/snow/snowgroove/expo/App.js`
  - `airef/snow/snowgroove/expo/src/page/page-loader.js`
  - `airef/snow/snowgroove/expo/src/common.js`
  - `airef/snow/snowgroove/expo/src/index.js`
  - `airef/snow/snowgroove/expo/src/settings.js`
  - `design/protocol.md`
- Files to create under `expo/`:
  - `expo/package.json`
  - `expo/app.json`
  - `expo/eas.json`
  - `expo/babel.config.js`
  - `expo/metro.config.js`
  - `expo/tsconfig.json`
  - `expo/App.js`
  - `expo/assets/icon/appicon.png`
  - `expo/assets/icon/splash.png`
  - `expo/assets/icon/android/tvbanner.png`
  - `expo/src/jsconfig.json`
  - `expo/src/index.js`
  - `expo/src/common.js`
  - `expo/src/constant.js`
  - `expo/src/settings.js`
  - `expo/src/routes.js`
  - `expo/src/pages.js`
  - `expo/src/util.js`
  - `expo/src/page/page-loader.js`
  - `expo/src/page/sign-in.js`
  - `expo/src/page/auth/auth-page-loader.js`
  - `expo/src/page/auth/wrap/chat.js`
  - `expo/src/page/auth/wrap/rooms.js`
  - `expo/src/page/auth/wrap/call.js`
  - `expo/src/page/auth/wrap/options.js`

## Constraints & Edge Cases
- Follow JS/React Native user coding rules strictly:
  - Never add ending semicolons in JS/TS files.
  - Never add comments to new code.
  - Never use single-character variable names.
  - Never use `StyleSheet`; use plain style objects placed ABOVE the component using them.
  - `navPush` returns a higher-order function by default; pass `{ func: false }` when calling imperatively.
- No cloud/external telemetry: pass `sentryUrl: null` to `Snow.createSnowApp({ appName: 'snowchat', appVersion: pkg.version })` and omit `@sentry/react-native/expo` plugin so there are zero cloud dependencies.
- `orientation` in `app.json` should be `"default"` (supports phone portrait for chat/walking and landscape for video calls/TV).
- `app.json` must include:
  - `"scheme": "snowchat"`
  - `expo-build-properties` with `android.usesCleartextTraffic: true`, `compileSdkVersion: 36`, `targetSdkVersion: 36`, `minSdkVersion: 26`, `buildToolsVersion: "36.1.0"`, `ndkVersion: "29.0.14206865"` (matching `snowgroove`).
  - `@config-plugins/react-native-webrtc` plugin.
  - `expo-splash-screen`, `expo-secure-store`, `expo-navigation-bar`.
  - Android `package: "com.simplepathstudios.snowchat"`, `permissions`: `CAMERA`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `ACCESS_NETWORK_STATE`, `INTERNET`, `BLUETOOTH`, `BLUETOOTH_CONNECT`, `WAKE_LOCK`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MICROPHONE`, `FOREGROUND_SERVICE_CAMERA`.
  - Android `intentFilters` for `VIEW` action (`DEFAULT`, `BROWSABLE` categories) matching `{ "scheme": "snowchat", "host": "join" }`.
  - iOS `bundleIdentifier: "com.simplepathstudios.snowchat"` and `infoPlist` with `NSCameraUsageDescription`, `NSMicrophoneUsageDescription`, `NSLocalNetworkUsageDescription`.
- `metro.config.js` should use `expo/metro-config` (`getDefaultConfig(__dirname)`) and set `config.resolver.extraNodeModules.snowchat = path.resolve(__dirname, 'src')` (so imports like `import { C, config } from 'snowchat'` resolve cleanly just like `snowgroove`).
- For placeholder icon assets (`appicon.png`, `splash.png`, `android/tvbanner.png`), generate clean valid PNG files with a small Python script (standard library `zlib`/`struct` or Pillow if installed) using the `snowchat` accent theme color (e.g. `#0EA5E9` sky/cyan on `#000000` background) so Expo prebuild/export never fails on missing image paths.

## Implementation Steps
- [ ] Create `expo/package.json` based on `snowgroove/expo/package.json` with `name: "snowchat"`, `version: "0.1.0"`, `@snowsuite/expo-snowui`, `expo`, `expo-build-properties`, `expo-constants`, `expo-keep-awake`, `expo-linking`, `expo-navigation-bar`, `expo-secure-store`, `expo-splash-screen`, `react`, `react-dom`, `react-native`, `react-native-safe-area-context`, `react-native-screens`, `react-native-uuid`, `react-native-web`, `react-native-webrtc`, `@config-plugins/react-native-webrtc`, `use-debounce`, and scripts (`start`, `android`, `ios`, `web`, `export:web`, `test`).
- [ ] Create `expo/app.json`, `expo/eas.json`, `expo/babel.config.js`, `expo/metro.config.js`, `expo/tsconfig.json`, and `expo/src/jsconfig.json`.
- [ ] Generate valid placeholder PNG assets at `expo/assets/icon/appicon.png` (1024x1024), `expo/assets/icon/splash.png` (1024x1024), and `expo/assets/icon/android/tvbanner.png` (320x180).
- [ ] Create `expo/App.js`, `expo/src/constant.js`, `expo/src/settings.js` (with `vondoomWebApiUrl = 'http://192.168.101.10:10073'`, `beastWebApiUrl = 'http://beast.9914.us:10073'`, `appScheme = 'snowchat'`, `clientVersion = '0.1.0'`), `expo/src/util.js` (helpers for timestamp formatting, HTTP-to-WS URL conversion, room ID sanitization), `expo/src/routes.js`, `expo/src/pages.js`, `expo/src/common.js`, and `expo/src/index.js`.
- [ ] Create minimal placeholder shells for `expo/src/page/page-loader.js`, `expo/src/page/sign-in.js`, `expo/src/page/auth/auth-page-loader.js`, `expo/src/page/auth/wrap/chat.js`, `expo/src/page/auth/wrap/rooms.js`, `expo/src/page/auth/wrap/call.js`, and `expo/src/page/auth/wrap/options.js` so every route registered in `routes.js` resolves to a valid component.
- [ ] Add a Node-runnable unit test `expo/src/__tests__/util.test.mjs` (using Node's built-in `node:test` and `node:assert/strict` so tests run fast and offline without external network dependency) testing `httpToWsUrl`, `sanitizeRoomId`, and `formatMessageTime` in `expo/src/util.js`, and wire `"test": "node --test src/__tests__/*.test.mjs"` in `expo/package.json`.

## Verification Steps
- [ ] Validate all JSON files in `expo/`: `python3 -c "import json, glob; [json.load(open(path)) for path in ['expo/package.json', 'expo/app.json', 'expo/eas.json', 'expo/tsconfig.json', 'expo/src/jsconfig.json']]; print('JSON OK')"`.
- [ ] Verify all referenced icon assets exist and have valid PNG signatures: `python3 -c "for path in ['expo/assets/icon/appicon.png', 'expo/assets/icon/splash.png', 'expo/assets/icon/android/tvbanner.png']: assert open(path, 'rb').read(8) == b'\\x89PNG\\r\\n\\x1a\\n'; print('PNG OK')"`.
- [ ] Run `cd expo && npm test` (or `node --test src/__tests__/*.test.mjs`) and confirm all utility tests pass.
- [ ] Verify `expo/app.json` contains `snowchat` scheme, `CAMERA` & `RECORD_AUDIO` Android permissions, `usesCleartextTraffic: true`, `@config-plugins/react-native-webrtc`, and `intentFilters` for `join`.
- [ ] Verify no JS files under `expo/` contain `StyleSheet`, ending semicolons, comments, or single-character variable names.

## Acceptance Criteria
- Complete Expo + SnowUI skeleton is in place with valid native WebRTC/deep-linking/permission configuration, working `snowchat` module alias, valid PNG assets, and passing utility unit tests.
