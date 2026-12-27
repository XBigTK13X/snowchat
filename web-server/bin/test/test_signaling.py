from contextlib import contextmanager

import pytest
from fastapi.testclient import TestClient

from bin.server import app
from settings import config


MEDIA = {'audio': True, 'video': False}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(config, 'ha_webhook_url', '')
    with TestClient(app) as test_client:
        yield test_client


@contextmanager
def connected(client, name, rooms=None):
    with client.websocket_connect('/ws') as socket:
        socket.send_json({'type': 'hello', 'peer_id': name, 'display_name': name})
        welcome = socket.receive_json()
        assert welcome['type'] == 'welcome'
        assert welcome['peer_id'] == name
        if rooms is not None:
            assert welcome['rooms'] == rooms
        yield socket


def join(socket, room_id='family', **fields):
    socket.send_json({'type': 'room_join', 'room_id': room_id, 'media': MEDIA, **fields})
    return socket.receive_json()


def peer_info(name, media=MEDIA):
    return {'peer_id': name, 'display_name': name, 'media': media}


def room_info(room_id, *names):
    return {'room_id': room_id, 'participant_count': len(names), 'participant_names': list(names)}


def assert_update(socket, *rooms):
    assert socket.receive_json() == {'type': 'rooms_update', 'rooms': list(rooms)}


def assert_error(socket):
    event = socket.receive_json()
    assert event['type'] == 'error'
    assert event['code'] == 'invalid_message'


def assert_peer_left(socket, peer_id, room_id='family'):
    assert socket.receive_json() == {'type': 'peer_left', 'room_id': room_id, 'peer_id': peer_id}


def test_three_peer_join_and_disconnect(client):
    with connected(client, 'Alex', []) as first, connected(client, 'Observer') as observer:
        assert join(first, ' family ') == {'type': 'room_joined', 'room_id': 'family', 'peers': []}
        for socket in (first, observer):
            assert_update(socket, room_info('family', 'Alex'))

        with connected(client, 'Sam', [room_info('family', 'Alex')]) as second:
            assert join(second) == {'type': 'room_joined', 'room_id': 'family', 'peers': [peer_info('Alex')]}
            assert first.receive_json() == {'type': 'peer_joined', 'room_id': 'family', 'peer': peer_info('Sam')}
            for socket in (first, second, observer):
                assert_update(socket, room_info('family', 'Alex', 'Sam'))

            with connected(client, 'Pat') as third:
                assert join(third) == {
                    'type': 'room_joined', 'room_id': 'family', 'peers': [peer_info('Alex'), peer_info('Sam')],
                }
                for socket in (first, second):
                    assert socket.receive_json() == {
                        'type': 'peer_joined', 'room_id': 'family', 'peer': peer_info('Pat'),
                    }
                for socket in (first, second, third, observer):
                    assert_update(socket, room_info('family', 'Alex', 'Sam', 'Pat'))

                assert client.get('/api/rooms').json() == {'rooms': [room_info('family', 'Alex', 'Sam', 'Pat')]}
                health = client.get('/api/health').json()
                assert health['room_count'] == 1
                assert health['participant_count'] == 4
                third.close(1006)
                for socket in (first, second):
                    assert_peer_left(socket, 'Pat')
                for socket in (first, second, observer):
                    assert_update(socket, room_info('family', 'Alex', 'Sam'))

            second.send_json({'type': 'room_leave', 'room_id': 'family'})
            assert_peer_left(first, 'Sam')
            for socket in (first, second, observer):
                assert_update(socket, room_info('family', 'Alex'))

        first.send_json({'type': 'room_leave', 'room_id': 'family'})
        for socket in (first, observer):
            assert_update(socket)
        assert client.get('/api/rooms').json() == {'rooms': []}
        assert client.get('/api/health').json()['room_count'] == 0


def test_targeted_signaling_and_media_state(client):
    with connected(client, 'Alex') as first, connected(client, 'Sam') as second, connected(client, 'Pat') as observer:
        assert join(first)['peers'] == []
        for socket in (first, second, observer):
            assert_update(socket, room_info('family', 'Alex'))
        assert join(second)['peers'] == [peer_info('Alex')]
        assert first.receive_json()['type'] == 'peer_joined'
        for socket in (first, second, observer):
            assert_update(socket, room_info('family', 'Alex', 'Sam'))

        for sender, receiver, sender_id, target_id, signal in (
            (first, second, 'Alex', 'Sam', {
                'type': 'signal_offer', 'description': {'type': 'offer', 'sdp': 'example offer'}, 'ice_restart': True,
            }),
            (second, first, 'Sam', 'Alex', {
                'type': 'signal_answer', 'description': {'type': 'answer', 'sdp': 'example answer'},
            }),
            (first, second, 'Alex', 'Sam', {
                'type': 'signal_ice', 'candidate': {'candidate': 'example candidate', 'sdpMLineIndex': 0},
            }),
            (first, second, 'Alex', 'Sam', {'type': 'signal_ice', 'candidate': None}),
        ):
            sender.send_json({**signal, 'room_id': 'family', 'target_peer_id': target_id, 'from_peer_id': 'Pat'})
            assert receiver.receive_json() == {**signal, 'room_id': 'family', 'from_peer_id': sender_id}

        media = {'audio': False, 'video': True}
        first.send_json({'type': 'media_state', 'room_id': 'family', 'media': media})
        assert second.receive_json() == {
            'type': 'peer_media_state', 'room_id': 'family', 'peer_id': 'Alex', 'media': media,
        }
        for socket in (first, observer):
            socket.send_json({'type': 'ping'})
            assert socket.receive_json() == {'type': 'pong'}

        assert join(first) == {'type': 'room_joined', 'room_id': 'family', 'peers': [peer_info('Sam')]}
        assert join(observer)['peers'] == [peer_info('Alex', media), peer_info('Sam')]
        for socket in (first, second):
            assert socket.receive_json() == {'type': 'peer_joined', 'room_id': 'family', 'peer': peer_info('Pat')}
        for socket in (first, second, observer):
            assert_update(socket, room_info('family', 'Alex', 'Sam', 'Pat'))


def test_invalid_signaling_and_room_switch(client):
    with client.websocket_connect('/ws') as anonymous:
        assert join(anonymous)['type'] == 'error'
        anonymous.send_json({'type': 'signal_ice', 'room_id': 'family', 'target_peer_id': 'Sam', 'candidate': None})
        assert_error(anonymous)

    with connected(client, 'Alex') as first, connected(client, 'Sam') as second:
        assert join(first)['type'] == 'room_joined'
        for socket in (first, second):
            assert_update(socket, room_info('family', 'Alex'))
        assert join(second, 'friends')['type'] == 'room_joined'
        for socket in (first, second):
            assert_update(socket, room_info('family', 'Alex'), room_info('friends', 'Sam'))

        for room_id in ('family', 'friends', '../family'):
            first.send_json({'type': 'signal_ice', 'room_id': room_id, 'target_peer_id': 'Sam', 'candidate': None})
            assert_error(first)
        for room_id in ('', 'family room', 'x' * 65, None):
            assert join(first, room_id)['type'] == 'error'
        first.send_json({'type': 'media_state', 'room_id': 'family', 'media': {'audio': 1, 'video': False}})
        assert_error(first)
        first.send_json({'type': 'room_leave', 'room_id': 'friends'})
        assert_error(first)

        assert join(second)['peers'] == [peer_info('Alex')]
        assert first.receive_json() == {'type': 'peer_joined', 'room_id': 'family', 'peer': peer_info('Sam')}
        for socket in (first, second):
            assert_update(socket, room_info('family', 'Alex', 'Sam'))

        assert join(second, 'friends')['peers'] == []
        assert_peer_left(first, 'Sam')
        for socket in (first, second):
            assert_update(socket, room_info('family', 'Alex'), room_info('friends', 'Sam'))
        second.close(1006)
        assert_update(first, room_info('family', 'Alex'))
