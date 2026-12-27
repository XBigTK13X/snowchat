import asyncio
from datetime import UTC, datetime
from threading import Event
from unittest.mock import AsyncMock, Mock

import httpx
import pytest
from fastapi.testclient import TestClient

from bin import server
from bin.test.test_signaling import MEDIA, assert_update, connected, join, room_info
from settings import config


WEBHOOK_URL = 'http://home-assistant.local/api/webhook/snowchat'
TIMESTAMP = '2026-01-01T12:00:00Z'


@pytest.fixture
def webhook(monkeypatch):
    monkeypatch.setattr(config, 'ha_webhook_url', WEBHOOK_URL)
    monkeypatch.setattr(config, 'ha_auth_token', '')
    monkeypatch.setattr(config, 'call_notify_cooldown_seconds', 30)
    monkeypatch.setattr(config, 'app_scheme', 'snowchat')
    request = httpx.Request('POST', WEBHOOK_URL)
    mock = AsyncMock(return_value=httpx.Response(200, request=request))
    monkeypatch.setattr(httpx.AsyncClient, 'post', mock)
    return mock


@pytest.mark.parametrize('token', ['', 'example-token'])
def test_first_room_member_posts_exact_payload_once(webhook, monkeypatch, token):
    monkeypatch.setattr(config, 'ha_auth_token', token)
    monkeypatch.setattr(server, 'utc_timestamp', lambda: TIMESTAMP)
    with TestClient(server.app) as client:
        with connected(client, 'Alex') as caller, connected(client, 'Sam') as receiver:
            assert join(caller)['peers'] == []
            for socket in (caller, receiver):
                assert_update(socket, room_info('family', 'Alex'))
            assert join(receiver)['type'] == 'room_joined'
            assert caller.receive_json()['type'] == 'peer_joined'
            for socket in (caller, receiver):
                assert_update(socket, room_info('family', 'Alex', 'Sam'))

    webhook.assert_awaited_once_with(
        WEBHOOK_URL,
        json={
            'event': 'call_started',
            'room_id': 'family',
            'caller_id': 'Alex',
            'caller_name': 'Alex',
            'media': MEDIA,
            'deep_link': 'snowchat://join/family',
            'android_click_action': 'deep-link://snowchat://join/family',
            'ios_url': 'deep-link://snowchat://join/family',
            'timestamp': TIMESTAMP,
        },
        headers={'Authorization': f'Bearer {token}'} if token else {},
    )


def test_cooldown_is_per_room_and_expires(webhook, monkeypatch):
    clock = Mock(return_value=100.0)
    monkeypatch.setattr(server, 'monotonic', clock)
    with TestClient(server.app) as client, connected(client, 'Alex') as caller:
        for room_id, now in (('family', 100), ('family', 101), ('friends', 101), ('family', 130)):
            clock.return_value = now
            assert join(caller, room_id)['type'] == 'room_joined'
            assert_update(caller, room_info(room_id, 'Alex'))
            caller.send_json({'type': 'room_leave', 'room_id': room_id})
            assert_update(caller)
    payloads = [call.kwargs['json'] for call in webhook.await_args_list]
    assert [payload['room_id'] for payload in payloads] == ['family', 'friends', 'family']
    for payload in payloads:
        assert payload['timestamp'].endswith('Z')
        assert datetime.fromisoformat(payload['timestamp']).tzinfo is UTC


@pytest.mark.parametrize('notify, url', [(False, WEBHOOK_URL), (True, '')])
def test_notification_can_be_disabled(webhook, monkeypatch, notify, url):
    monkeypatch.setattr(config, 'ha_webhook_url', url)
    with TestClient(server.app) as client, connected(client, 'Alex') as caller:
        assert join(caller, notify=notify)['type'] == 'room_joined'
        assert_update(caller, room_info('family', 'Alex'))
    webhook.assert_not_awaited()


@pytest.mark.parametrize('failure', ['network', 'status'])
def test_webhook_failure_does_not_break_room_join(webhook, caplog, failure):
    if failure == 'network':
        webhook.side_effect = httpx.ConnectError('unreachable')
        expected_log = 'Home Assistant call webhook failed (ConnectError)'
    else:
        webhook.return_value = httpx.Response(503, request=httpx.Request('POST', WEBHOOK_URL))
        expected_log = 'Home Assistant call webhook returned HTTP 503'
    with TestClient(server.app) as client, connected(client, 'Alex') as caller:
        assert join(caller)['type'] == 'room_joined'
        assert_update(caller, room_info('family', 'Alex'))
        caller.send_json({'type': 'ping'})
        assert caller.receive_json() == {'type': 'pong'}
    webhook.assert_awaited_once()
    assert expected_log in caplog.text


def test_slow_webhook_does_not_block_signaling(webhook):
    started = Event()
    release = asyncio.Event()

    async def slow_post(*args, **kwargs):
        started.set()
        await asyncio.wait_for(release.wait(), timeout=2)
        return webhook.return_value

    webhook.side_effect = slow_post
    with TestClient(server.app) as client, connected(client, 'Alex') as caller:
        try:
            assert join(caller)['type'] == 'room_joined'
            assert started.wait(timeout=2)
            assert_update(caller, room_info('family', 'Alex'))
            caller.send_json({'type': 'ping'})
            assert caller.receive_json() == {'type': 'pong'}
        finally:
            client.portal.call(release.set)
    webhook.assert_awaited_once()
