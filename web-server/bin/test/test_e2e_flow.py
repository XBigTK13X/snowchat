import json

from fastapi.testclient import TestClient

from bin.server import app
from bin.test.test_chat import chat_log_path, hello
from bin.test.test_signaling import assert_peer_left, assert_update, join, room_info


MEDIA = {'audio': True, 'video': True}


def relay(sender, receiver, sender_id, receiver_id, **signal):
    sender.send_json({**signal, 'target_peer_id': receiver_id})
    assert receiver.receive_json() == {**signal, 'from_peer_id': sender_id}


def test_family_chat_and_call_flow(chat_log_path):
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

            assert join(alex, media=MEDIA) == {'type': 'room_joined', 'peers': []}
            for socket in (alex, sam):
                assert_update(socket, 'Alex')
            assert join(sam, media=MEDIA) == {
                'type': 'room_joined',
                'peers': [{'peer_id': 'alex-device', 'display_name': 'Alex', 'media': MEDIA}],
            }
            assert alex.receive_json() == {
                'type': 'peer_joined',
                'peer': {'peer_id': 'sam-device', 'display_name': 'Sam', 'media': MEDIA},
            }
            for socket in (alex, sam):
                assert_update(socket, 'Alex', 'Sam')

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
            alex.send_json({'type': 'media_state', 'media': media})
            assert sam.receive_json() == {
                'type': 'peer_media_state', 'peer_id': 'alex-device', 'media': media,
            }
            alex.send_json({'type': 'room_leave'})
            assert_peer_left(sam, 'alex-device')
            for socket in (alex, sam):
                assert_update(socket, 'Sam')
        assert_update(alex)
        assert client.get('/api/room').raise_for_status().json() == {'room': room_info()}
        assert client.get('/api/health').raise_for_status().json()['participant_count'] == 1
