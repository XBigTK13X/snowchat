import json
from functools import partial
from threading import Event

import httpx
from fastapi.testclient import TestClient

from bin.server import app
from bin.test.test_chat import chat_log_path, hello
from bin.test.test_signaling import assert_peer_left, assert_update, join, room_info
from settings import config


ROOM_ID = 'family-room'
MEDIA = {'audio': True, 'video': True}
WEBHOOK_URL = 'http://home-assistant.local/api/webhook/snowchat'


def relay(sender, receiver, sender_id, receiver_id, **signal):
    sender.send_json({**signal, 'room_id': ROOM_ID, 'target_peer_id': receiver_id})
    assert receiver.receive_json() == {**signal, 'room_id': ROOM_ID, 'from_peer_id': sender_id}


def test_family_chat_and_call_flow(chat_log_path, monkeypatch):
    requests = []
    notification_received = Event()

    def receive_webhook(request):
        requests.append(request)
        notification_received.set()
        return httpx.Response(204)

    transport = httpx.MockTransport(receive_webhook)
    monkeypatch.setattr(httpx, 'AsyncClient', partial(httpx.AsyncClient, transport=transport))
    monkeypatch.setattr(config, 'ha_webhook_url', WEBHOOK_URL)
    monkeypatch.setattr(config, 'ha_auth_token', '')
    monkeypatch.setattr(config, 'app_scheme', 'snowchat')
    monkeypatch.setattr(config, 'call_notify_cooldown_seconds', 0)

    with TestClient(app) as client, client.websocket_connect('/ws') as alex:
        assert hello(alex, 'alex-device', 'Alex') == []
        with client.websocket_connect('/ws') as sam:
            assert hello(sam, 'sam-device', 'Sam') == []
            alex.send_json({'type': 'chat_send', 'text': 'Dinner is ready! 🍲'})
            chat_event = sam.receive_json()
            assert chat_event['type'] == 'chat_message'
            assert alex.receive_json() == chat_event
            message = chat_event['message']
            assert message['sender_id'] == 'alex-device'
            assert message['sender_name'] == 'Alex'
            assert message['text'] == 'Dinner is ready! 🍲'
            with open(chat_log_path, encoding='utf-8') as chat_log:
                lines = chat_log.readlines()
            assert len(lines) == 1 and lines[0].endswith('\n')
            assert json.loads(lines[0]) == message
            assert client.get('/api/chat/history').raise_for_status().json() == {'messages': [message]}

            assert join(alex, ROOM_ID, media=MEDIA) == {
                'type': 'room_joined', 'room_id': ROOM_ID, 'peers': [],
            }
            for socket in (alex, sam):
                assert_update(socket, room_info(ROOM_ID, 'Alex'))
            assert notification_received.wait(timeout=2)
            request = requests[0]
            assert request.method == 'POST'
            assert request.url == WEBHOOK_URL
            payload = json.loads(request.content)
            assert payload['event'] == 'call_started'
            assert payload['room_id'] == ROOM_ID
            assert payload['caller_id'] == 'alex-device'
            assert payload['caller_name'] == 'Alex'
            assert payload['media'] == MEDIA
            assert payload['deep_link'] == 'snowchat://join/family-room'
            assert payload['android_click_action'] == 'deep-link://snowchat://join/family-room'
            assert payload['ios_url'] == 'deep-link://snowchat://join/family-room'

            assert join(sam, ROOM_ID, media=MEDIA) == {
                'type': 'room_joined', 'room_id': ROOM_ID,
                'peers': [{'peer_id': 'alex-device', 'display_name': 'Alex', 'media': MEDIA}],
            }
            assert alex.receive_json() == {
                'type': 'peer_joined', 'room_id': ROOM_ID,
                'peer': {'peer_id': 'sam-device', 'display_name': 'Sam', 'media': MEDIA},
            }
            for socket in (alex, sam):
                assert_update(socket, room_info(ROOM_ID, 'Alex', 'Sam'))

            relay(sam, alex, 'sam-device', 'alex-device', type='signal_offer', ice_restart=False,
                  description={'type': 'offer', 'sdp': 'v=0\r\na=ice-ufrag:sam1\r\n'})
            relay(alex, sam, 'alex-device', 'sam-device', type='signal_answer',
                  description={'type': 'answer', 'sdp': 'v=0\r\na=ice-ufrag:alex1\r\n'})
            relay(sam, alex, 'sam-device', 'alex-device', type='signal_ice', candidate={
                'candidate': 'candidate:1 1 UDP 2122260223 192.168.1.20 50000 typ host',
                'sdpMid': '0', 'sdpMLineIndex': 0,
            })
            relay(alex, sam, 'alex-device', 'sam-device', type='signal_ice', candidate={
                'candidate': 'candidate:2 1 UDP 2122260223 192.168.1.21 50001 typ host',
                'sdpMid': '0', 'sdpMLineIndex': 0,
            })
            relay(sam, alex, 'sam-device', 'alex-device', type='signal_offer', ice_restart=True,
                  description={'type': 'offer', 'sdp': 'v=0\r\na=ice-ufrag:sam2\r\n'})
            relay(alex, sam, 'alex-device', 'sam-device', type='signal_answer',
                  description={'type': 'answer', 'sdp': 'v=0\r\na=ice-ufrag:alex2\r\n'})

            media = {'audio': True, 'video': False}
            alex.send_json({'type': 'media_state', 'room_id': ROOM_ID, 'media': media})
            assert sam.receive_json() == {
                'type': 'peer_media_state', 'room_id': ROOM_ID, 'peer_id': 'alex-device', 'media': media,
            }
            alex.send_json({'type': 'room_leave', 'room_id': ROOM_ID})
            assert_peer_left(sam, 'alex-device', ROOM_ID)
            for socket in (alex, sam):
                assert_update(socket, room_info(ROOM_ID, 'Sam'))
        assert_update(alex)
        assert client.get('/api/rooms').raise_for_status().json() == {'rooms': []}
        assert client.get('/api/health').raise_for_status().json()['participant_count'] == 1

    assert len(requests) == 1
