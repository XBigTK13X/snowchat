# Home Assistant call alerts

Snowchat remains asleep until opened. The server optionally posts to a Home Assistant webhook when the first participant enters an empty room. Set `SNOWCHAT_HA_WEBHOOK_URL` to the local webhook URL; an empty value disables delivery. Set `SNOWCHAT_HA_AUTH_TOKEN` to send an optional `Authorization: Bearer <token>` header. `SNOWCHAT_CALL_NOTIFY_COOLDOWN_SECONDS` controls the per-room cooldown, default 30 seconds. Only a transition from zero to one participants triggers a POST, unless `notify: false` is supplied or the room is within its cooldown. Dispatch asynchronously with a short timeout; log failures and non-2xx responses without interrupting the call.

The POST has content type `application/json`:

```json
{"event":"call_started","room_id":"family","caller_id":"device-id","caller_name":"Alex","media":{"audio":true,"video":false},"deep_link":"snowchat://join/family","android_click_action":"deep-link://snowchat://join/family","ios_url":"deep-link://snowchat://join/family","timestamp":"2026-01-01T12:00:00Z"}
```

`caller_id` is the caller's peer ID, and `timestamp` is ISO-8601 UTC. Use a Home Assistant webhook trigger with POST allowed and `local_only: true`; protect the webhook URL and arrange LAN access. The planned `home-assistant/call-notification-automation.yaml` provides an automation template.

For Android Companion App notifications, set `ttl: 0`, `priority: high`, `channel: snowchat_calls`, `importance: max`, and `clickAction` to the payload's `android_click_action`. Configure the dedicated channel's sound and vibration on the device; `alarm_stream` is an alternative for alarm behavior. For iOS, set `push.interruption-level: time-sensitive` and `url` to `ios_url`, and enable time-sensitive notifications on the device. Configure recipient actions or conditions to exclude the caller's device using a mapping from `caller_id` to notification service; `caller_name` can be used for a simple household example but is not a unique identity. Notification delivery depends on Home Assistant and its Companion App infrastructure; Snowchat itself does not integrate APNs or FCM.
