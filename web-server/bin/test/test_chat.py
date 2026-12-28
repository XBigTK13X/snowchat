import json
import os
from datetime import UTC, datetime
from uuid import UUID

import pytest
from fastapi.testclient import TestClient

from bin.server import app
from settings import Config, config


@pytest.fixture
def chat_log_path(tmp_path, monkeypatch):
    path = os.path.join(str(tmp_path), 'chat.jsonl')
    monkeypatch.setattr(config, 'chat_log_path', path)
    return path


@pytest.fixture
def client(chat_log_path):
    with TestClient(app) as test_client:
        yield test_client


def hello(socket, peer_id, display_name):
    socket.send_json({'type': 'hello', 'peer_id': peer_id, 'display_name': display_name})
    welcome = socket.receive_json()
    assert welcome['type'] == 'welcome'
    assert welcome['peer_id'] == peer_id
    assert welcome['room'] == {'participant_count': 0, 'participant_names': []}
    return welcome['history']


def assert_error(socket):
    error = socket.receive_json()
    assert error['type'] == 'error'
    assert error['code'] == 'invalid_message'
    assert error['message']


def test_config_overrides(tmp_path, monkeypatch):
    monkeypatch.setenv('SNOWCHAT_APP_DATA_DIR', str(tmp_path))
    monkeypatch.delenv('SNOWCHAT_CHAT_LOG_PATH', raising=False)
    monkeypatch.setenv('SNOWCHAT_PORT', '10080')
    monkeypatch.setenv('SNOWCHAT_HISTORY_LIMIT', '25')
    overridden = Config()
    assert overridden.port == 10080
    assert overridden.history_limit == 25
    assert overridden.chat_log_path == os.path.join(str(tmp_path), 'chat.jsonl')

    custom_path = os.path.join(str(tmp_path), 'custom.jsonl')
    monkeypatch.setenv('SNOWCHAT_CHAT_LOG_PATH', custom_path)
    assert Config().chat_log_path == custom_path


def test_health_and_empty_history(client, chat_log_path):
    response = client.get('/api/health', headers={'Origin': 'http://snowchat.local'})
    assert response.status_code == 200
    assert response.headers['access-control-allow-origin'] == '*'
    assert response.json() == {
        'status': 'ok', 'version': config.server_version,
        'participant_count': 0, 'call_participant_count': 0,
    }
    assert client.get('/api/room').json() == {'room': {'participant_count': 0, 'participant_names': []}}
    assert client.get('/api/chat/history').json() == {'messages': []}
    assert not os.path.exists(chat_log_path)


def test_broadcast_and_persistence(client, chat_log_path, monkeypatch):
    nested_path = os.path.join(os.path.dirname(chat_log_path), 'nested', 'chat.jsonl')
    monkeypatch.setattr(config, 'chat_log_path', nested_path)
    with client.websocket_connect('/ws') as sender, client.websocket_connect('/api/ws') as receiver:
        assert hello(sender, 'alex-device', 'Alex') == []
        assert hello(receiver, 'sam-device', 'Sam') == []
        assert client.get('/api/health').json()['participant_count'] == 2

        sender.send_json({
            'type': 'chat_send', 'text': '  Hello, Sam! ☃  ',
            'sender_id': 'sam-device', 'sender_name': 'Sam',
        })
        event = sender.receive_json()
        assert event['type'] == 'chat_message'
        assert receiver.receive_json() == event
        record = event['message']
        assert record['sender_id'] == 'alex-device'
        assert record['sender_name'] == 'Alex'
        assert record['text'] == 'Hello, Sam! ☃'
        assert UUID(record['id']).version == 4
        assert record['timestamp'].endswith('Z')
        assert datetime.fromisoformat(record['timestamp']).tzinfo is UTC

        with open(nested_path, encoding='utf-8') as chat_log:
            assert [json.loads(line) for line in chat_log] == [record]

    assert client.get('/api/health').json()['participant_count'] == 0
    assert client.get('/api/chat/history').json() == {'messages': [record]}
    with client.websocket_connect('/ws') as newcomer:
        assert hello(newcomer, 'sam-device', 'Sam') == [record]


def test_display_name_update_applies_to_subsequent_messages(client):
    with client.websocket_connect('/ws') as sender, client.websocket_connect('/ws') as receiver:
        hello(sender, 'alex-device', 'Guest-1234')
        hello(receiver, 'sam-device', 'Sam')

        sender.send_json({'type': 'set_display_name', 'display_name': '  '})
        assert_error(sender)

        sender.send_json({'type': 'set_display_name', 'display_name': '  Alex  '})
        assert sender.receive_json() == {'type': 'display_name_updated', 'display_name': 'Alex'}

        sender.send_json({'type': 'chat_send', 'text': 'Renamed!'})
        event = sender.receive_json()
        assert receiver.receive_json() == event
        assert event['message']['sender_name'] == 'Alex'


def test_history_limits(client, chat_log_path, monkeypatch):
    records = [{'id': str(index)} for index in range(501)]
    monkeypatch.setattr(config, 'history_limit', 2)
    with open(chat_log_path, 'w', encoding='utf-8') as chat_log:
        for record in records:
            chat_log.write(json.dumps(record) + '\n')

    assert client.get('/api/chat/history').json() == {'messages': records[-2:]}
    assert client.get('/api/chat/history?limit=0').json() == {'messages': records[-1:]}
    assert client.get('/api/chat/history?limit=999').json() == {'messages': records[-500:]}
    with client.websocket_connect('/ws') as socket:
        assert hello(socket, 'alex-device', 'Alex') == records[-2:]
        socket.send_json({'type': 'chat_history', 'limit': 3})
        assert socket.receive_json() == {'type': 'chat_history', 'messages': records[-3:]}
        socket.send_json({'type': 'chat_history', 'limit': True})
        assert_error(socket)


def test_history_skips_malformed_lines_and_recovers_truncated_tail(client, chat_log_path):
    with open(chat_log_path, 'wb') as chat_log:
        chat_log.write(b'{"id":"first"}\ninvalid\n{"id":"\xff"}\n[]\n{"id":"second"}\n{"id":')
    records = [{'id': 'first'}, {'id': 'second'}]
    assert client.get('/api/chat/history').json() == {'messages': records}
    with client.websocket_connect('/ws') as socket:
        assert hello(socket, 'alex-device', 'Alex') == records
        socket.send_json({'type': 'chat_send', 'text': 'After truncation'})
        event = socket.receive_json()
        assert event['type'] == 'chat_message'
    assert client.get('/api/chat/history').json() == {'messages': [*records, event['message']]}


@pytest.mark.parametrize('text', ['', ' \t\n ', 'x' * 4001, 42])
def test_invalid_chat_is_not_persisted(client, chat_log_path, text):
    with client.websocket_connect('/ws') as socket:
        hello(socket, 'alex-device', 'Alex')
        socket.send_json({'type': 'chat_send', 'text': text})
        assert_error(socket)
    assert not os.path.exists(chat_log_path)
    assert client.get('/api/chat/history').json() == {'messages': []}


def test_protocol_errors_and_ping(client):
    with client.websocket_connect('/ws') as first, client.websocket_connect('/ws') as second:
        first.send_text('{')
        assert_error(first)
        first.send_json({'type': 'ping'})
        assert_error(first)
        first.send_json({'type': 'hello', 'peer_id': 'alex-device', 'display_name': ' '})
        assert_error(first)
        hello(first, 'alex-device', 'Alex')
        hello(second, 'sam-device', 'Sam')

        first.send_json({'type': 'unknown'})
        assert_error(first)
        first.send_json({'type': 'ping'})
        assert first.receive_json() == {'type': 'pong'}


def test_reconnecting_same_peer_id_replaces_stale_connection(client):
    with client.websocket_connect('/ws') as first:
        hello(first, 'alex-device', 'Alex')
        with client.websocket_connect('/ws') as replacement:
            hello(replacement, 'alex-device', 'Alex')
            assert client.get('/api/health').json()['participant_count'] == 1
            replacement.send_json({'type': 'ping'})
            assert replacement.receive_json() == {'type': 'pong'}
        assert client.get('/api/health').json()['participant_count'] == 0


def test_concurrent_chat_writes(client, chat_log_path):
    with client.websocket_connect('/ws') as first, client.websocket_connect('/ws') as second:
        hello(first, 'alex-device', 'Alex')
        hello(second, 'sam-device', 'Sam')
        first.send_json({'type': 'chat_send', 'text': 'First sender'})
        second.send_json({'type': 'chat_send', 'text': 'Second sender'})
        first_events = [first.receive_json(), first.receive_json()]
        second_events = [second.receive_json(), second.receive_json()]

    assert all(event['type'] == 'chat_message' for event in first_events)
    assert second_events == first_events
    records = [event['message'] for event in first_events]
    assert {record['sender_id'] for record in records} == {'alex-device', 'sam-device'}
    assert len({record['id'] for record in records}) == 2
    with open(chat_log_path, encoding='utf-8') as chat_log:
        assert [json.loads(line) for line in chat_log] == records
