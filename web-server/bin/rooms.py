import asyncio
import json
import re
from dataclasses import dataclass, field

from fastapi import WebSocket, WebSocketDisconnect


SIGNAL_TYPES = {'signal_offer', 'signal_answer', 'signal_ice'}
ROOM_TYPES = {'room_join', 'room_leave', 'media_state'} | SIGNAL_TYPES


@dataclass
class Peer:
    peer_id: str
    display_name: str
    websocket: WebSocket
    room_id: str | None = None
    media: dict[str, bool] = field(default_factory=dict)
    send_lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    def summary(self):
        return {'peer_id': self.peer_id, 'display_name': self.display_name, 'media': self.media}

    async def send(self, payload):
        async with self.send_lock:
            await self.websocket.send_json(payload)

    async def deliver(self, payload):
        try:
            await self.send(payload)
        except (WebSocketDisconnect, OSError, RuntimeError):
            pass


def room_id_from(event):
    room_id = event.get('room_id')
    if not isinstance(room_id, str) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', room_id.strip()):
        raise ValueError('Invalid room_id')
    return room_id.strip()


def media_from(event):
    media = event.get('media')
    if not isinstance(media, dict) or any(type(media.get(key)) is not bool for key in ('audio', 'video')):
        raise ValueError('media must contain boolean audio and video')
    return {'audio': media['audio'], 'video': media['video']}


def signal_from(event, room_id, peer_id):
    event_type = event['type']
    payload = {'type': event_type, 'room_id': room_id, 'from_peer_id': peer_id}
    if event_type == 'signal_ice':
        candidate = event.get('candidate')
        if 'candidate' not in event or (candidate is not None and not isinstance(candidate, dict)):
            raise ValueError('candidate must be an object or null')
        payload['candidate'] = candidate
    else:
        description = event.get('description')
        if (
            not isinstance(description, dict)
            or description.get('type') != event_type.removeprefix('signal_')
            or not isinstance(description.get('sdp'), str)
        ):
            raise ValueError('Invalid session description')
        payload['description'] = description
        if event_type == 'signal_offer':
            ice_restart = event.get('ice_restart', False)
            if type(ice_restart) is not bool:
                raise ValueError('ice_restart must be a boolean')
            payload['ice_restart'] = ice_restart
    json.dumps(payload, ensure_ascii=False, allow_nan=False).encode('utf-8')
    return payload


class ConnectionHub:
    def __init__(self, notify_call):
        self.peers: dict[str, Peer] = {}
        self.rooms: dict[str, dict[str, Peer]] = {}
        self.room_lock = asyncio.Lock()
        self.notify_call = notify_call

    def room_summaries(self):
        return [
            {
                'room_id': room_id,
                'participant_count': len(members),
                'participant_names': [member.display_name for member in members.values()],
            }
            for room_id, members in self.rooms.items()
        ]

    async def broadcast(self, payload, peers=None):
        recipients = self.peers.values() if peers is None else peers
        await asyncio.gather(*(peer.deliver(payload) for peer in recipients))

    async def broadcast_rooms(self):
        await self.broadcast({'type': 'rooms_update', 'rooms': self.room_summaries()})

    async def disconnect(self, peer):
        async with self.room_lock:
            del self.peers[peer.peer_id]
            if peer.room_id is not None:
                await self.leave(peer)
                await self.broadcast_rooms()

    async def leave(self, peer):
        room_id = peer.room_id
        members = self.rooms[room_id]
        del members[peer.peer_id]
        peer.room_id = None
        if not members:
            del self.rooms[room_id]
        else:
            await self.broadcast(
                {'type': 'peer_left', 'room_id': room_id, 'peer_id': peer.peer_id},
                members.values(),
            )

    async def join(self, peer, room_id, media, notify):
        if peer.room_id == room_id:
            members = self.rooms[room_id]
            existing = [member.summary() for member in members.values() if member is not peer]
            await peer.deliver({'type': 'room_joined', 'room_id': room_id, 'peers': existing})
            return

        if peer.room_id is not None:
            await self.leave(peer)
        members = self.rooms.setdefault(room_id, {})
        existing = list(members.values())
        members[peer.peer_id] = peer
        peer.room_id = room_id
        peer.media = media
        if not existing and notify:
            self.notify_call(room_id, peer)
        await peer.deliver({
            'type': 'room_joined', 'room_id': room_id,
            'peers': [member.summary() for member in existing],
        })
        await self.broadcast({'type': 'peer_joined', 'room_id': room_id, 'peer': peer.summary()}, existing)
        await self.broadcast_rooms()

    async def handle_room_event(self, peer, event):
        room_id = room_id_from(event)
        event_type = event['type']
        async with self.room_lock:
            if event_type == 'room_join':
                notify = event.get('notify', True)
                if type(notify) is not bool:
                    raise ValueError('notify must be a boolean')
                await self.join(peer, room_id, media_from(event), notify)
                return
            if peer.room_id != room_id:
                raise ValueError('Join the specified room first')
            members = self.rooms[room_id]
            if event_type == 'room_leave':
                await self.leave(peer)
                await self.broadcast_rooms()
            elif event_type == 'media_state':
                peer.media = media_from(event)
                await self.broadcast(
                    {'type': 'peer_media_state', 'room_id': room_id, 'peer_id': peer.peer_id, 'media': peer.media},
                    (member for member in members.values() if member is not peer),
                )
            else:
                target_id = event.get('target_peer_id')
                if not isinstance(target_id, str) or target_id not in members:
                    raise ValueError('Target peer must be in the specified room')
                await members[target_id].deliver(signal_from(event, room_id, peer.peer_id))
