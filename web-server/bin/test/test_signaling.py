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
def connected(client, name, room=None):
    with client.websocket_connect('/ws') as socket:
        socket.send_json({'type': 'hello', 'peer_id': name, 'display_name': name})
        welcome = socket.receive_json()
        assert welcome['type'] == 'welcome'
        assert welcome['peer_id'] == name
        if room is not None:
            assert welcome['room'] == room
        yield socket


def join(socket, **fields):
    socket.send_json({'type': 'room_join', 'media': MEDIA, **fields})
    return socket.receive_json()


def peer_info(name, display_name=None, media=MEDIA):
    return {'peer_id': name, 'display_name': display_name or name, 'media': media}


def room_info(*names):
    return {'participant_count': len(names), 'participant_names': list(names)}


def assert_update(socket, *names):
    assert socket.receive_json() == {'type': 'room_update', 'room': room_info(*names)}


def assert_error(socket):
    event = socket.receive_json()
    assert event['type'] == 'error'
    assert event['code'] == 'invalid_message'


def assert_peer_left(socket, peer_id):
    assert socket.receive_json() == {'type': 'peer_left', 'peer_id': peer_id}


def test_three_peer_join_rename_and_disconnect(client):
    with connected(client, 'Alex', room_info()) as first, connected(client, 'Observer') as observer:
        assert join(first) == {'type': 'room_joined', 'peers': []}
        for socket in (first, observer):
            assert_update(socket, 'Alex')

        with connected(client, 'Sam', room_info('Alex')) as second:
            assert join(second) == {'type': 'room_joined', 'peers': [peer_info('Alex')]}
            assert first.receive_json() == {'type': 'peer_joined', 'peer': peer_info('Sam')}
            for socket in (first, second, observer):
                assert_update(socket, 'Alex', 'Sam')

            first.send_json({'type': 'set_display_name', 'display_name': 'Alexander'})
            assert second.receive_json() == {'type': 'peer_updated', 'peer': peer_info('Alex', 'Alexander')}
            for socket in (first, second, observer):
                assert_update(socket, 'Alexander', 'Sam')
            assert first.receive_json() == {'type': 'display_name_updated', 'display_name': 'Alexander'}

            with connected(client, 'Pat') as third:
                assert join(third) == {
                    'type': 'room_joined', 'peers': [peer_info('Alex', 'Alexander'), peer_info('Sam')],
                }
                for socket in (first, second):
                    assert socket.receive_json() == {'type': 'peer_joined', 'peer': peer_info('Pat')}
                for socket in (first, second, third, observer):
                    assert_update(socket, 'Alexander', 'Sam', 'Pat')

                assert client.get('/api/room').json() == {'room': room_info('Alexander', 'Sam', 'Pat')}
                health = client.get('/api/health').json()
                assert health['call_participant_count'] == 3
                assert health['participant_count'] == 4
                third.close(1006)
                for socket in (first, second):
                    assert_peer_left(socket, 'Pat')
                for socket in (first, second, observer):
                    assert_update(socket, 'Alexander', 'Sam')

            second.send_json({'type': 'room_leave'})
            assert_peer_left(first, 'Sam')
            for socket in (first, second, observer):
                assert_update(socket, 'Alexander')

        first.send_json({'type': 'room_leave'})
        for socket in (first, observer):
            assert_update(socket)
        assert client.get('/api/room').json() == {'room': room_info()}
        assert client.get('/api/health').json()['call_participant_count'] == 0


def test_targeted_signaling_and_media_state(client):
    with connected(client, 'Alex') as first, connected(client, 'Sam') as second, connected(client, 'Pat') as observer:
        assert join(first)['peers'] == []
        for socket in (first, second, observer):
            assert_update(socket, 'Alex')
        assert join(second)['peers'] == [peer_info('Alex')]
        assert first.receive_json()['type'] == 'peer_joined'
        for socket in (first, second, observer):
            assert_update(socket, 'Alex', 'Sam')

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
            sender.send_json({**signal, 'target_peer_id': target_id, 'from_peer_id': 'Pat'})
            assert receiver.receive_json() == {**signal, 'from_peer_id': sender_id}

        media = {'audio': False, 'video': True}
        first.send_json({'type': 'media_state', 'media': media})
        assert second.receive_json() == {
            'type': 'peer_media_state', 'peer_id': 'Alex', 'media': media,
        }
        for socket in (first, observer):
            socket.send_json({'type': 'ping'})
            assert socket.receive_json() == {'type': 'pong'}

        assert join(first) == {'type': 'room_joined', 'peers': [peer_info('Sam')]}
        assert join(observer)['peers'] == [peer_info('Alex', media=media), peer_info('Sam')]
        for socket in (first, second):
            assert socket.receive_json() == {'type': 'peer_joined', 'peer': peer_info('Pat')}
        for socket in (first, second, observer):
            assert_update(socket, 'Alex', 'Sam', 'Pat')


def test_invalid_signaling_and_not_in_room_errors(client):
    with client.websocket_connect('/ws') as anonymous:
        assert join(anonymous)['type'] == 'error'
        anonymous.send_json({'type': 'signal_ice', 'target_peer_id': 'Sam', 'candidate': None})
        assert_error(anonymous)

    with connected(client, 'Alex') as first, connected(client, 'Sam') as second:
        first.send_json({'type': 'room_leave'})
        assert_error(first)
        first.send_json({'type': 'signal_ice', 'target_peer_id': 'Sam', 'candidate': None})
        assert_error(first)

        assert join(first)['type'] == 'room_joined'
        for socket in (first, second):
            assert_update(socket, 'Alex')

        first.send_json({'type': 'signal_ice', 'target_peer_id': 'Sam', 'candidate': None})
        assert_error(first)
        first.send_json({'type': 'media_state', 'media': {'audio': 1, 'video': False}})
        assert_error(first)


def test_reconnecting_peer_replaces_stale_room_member_and_rejoins_cleanly(client):
    with connected(client, 'Alex') as alex_old, connected(client, 'Sam') as sam:
        assert join(alex_old) == {'type': 'room_joined', 'peers': []}
        for socket in (alex_old, sam):
            assert_update(socket, 'Alex')
        assert join(sam) == {'type': 'room_joined', 'peers': [peer_info('Alex')]}
        assert alex_old.receive_json() == {'type': 'peer_joined', 'peer': peer_info('Sam')}
        for socket in (alex_old, sam):
            assert_update(socket, 'Alex', 'Sam')

        with connected(client, 'Alex', room_info('Sam')) as alex_new:
            assert_peer_left(sam, 'Alex')
            assert_update(sam, 'Sam')

            assert join(alex_new, notify=False) == {'type': 'room_joined', 'peers': [peer_info('Sam')]}
            assert sam.receive_json() == {'type': 'peer_joined', 'peer': peer_info('Alex')}
            for socket in (alex_new, sam):
                assert_update(socket, 'Sam', 'Alex')

            alex_old.close()
            assert client.get('/api/health').json()['call_participant_count'] == 2
            alex_new.send_json({'type': 'ping'})
            assert alex_new.receive_json() == {'type': 'pong'}
