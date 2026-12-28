import asyncio
import json
from dataclasses import dataclass, field

from fastapi import WebSocket, WebSocketDisconnect


SIGNAL_TYPES = {'signal_offer', 'signal_answer', 'signal_ice'}
ROOM_TYPES = {'room_join', 'room_leave', 'media_state'} | SIGNAL_TYPES
SEND_TIMEOUT_SECONDS = 5.0
CLOSE_TIMEOUT_SECONDS = 1.0


@dataclass
class Peer:
    peer_id: str
    display_name: str
    websocket: WebSocket
    in_room: bool = False
    media: dict[str, bool] = field(default_factory=dict)
    send_lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    def summary(self):
        return {'peer_id': self.peer_id, 'display_name': self.display_name, 'media': self.media}

    async def send(self, payload):
        async with self.send_lock:
            await self.websocket.send_json(payload)

    async def close(self, code=1000, reason=''):
        try:
            await asyncio.wait_for(self.websocket.close(code=code, reason=reason), timeout=CLOSE_TIMEOUT_SECONDS)
        except (WebSocketDisconnect, OSError, RuntimeError, TimeoutError):
            pass

    async def deliver(self, payload):
        try:
            await asyncio.wait_for(self.send(payload), timeout=SEND_TIMEOUT_SECONDS)
        except TimeoutError:
            await self.close(code=1011, reason='Send timeout')
        except (WebSocketDisconnect, OSError, RuntimeError):
            pass


def media_from(event):
    media = event.get('media')
    if not isinstance(media, dict) or any(type(media.get(key)) is not bool for key in ('audio', 'video')):
        raise ValueError('media must contain boolean audio and video')
    return {'audio': media['audio'], 'video': media['video']}


def signal_from(event, peer_id):
    event_type = event['type']
    payload = {'type': event_type, 'from_peer_id': peer_id}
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
        self.room_members: dict[str, Peer] = {}
        self.room_lock = asyncio.Lock()
        self.notify_call = notify_call

    def room_summary(self):
        return {
            'participant_count': len(self.room_members),
            'participant_names': [member.display_name for member in self.room_members.values()],
        }

    async def broadcast(self, payload, peers=None):
        recipients = self.peers.values() if peers is None else peers
        await asyncio.gather(*(peer.deliver(payload) for peer in recipients))

    async def broadcast_room(self):
        await self.broadcast({'type': 'room_update', 'room': self.room_summary()})

    async def register(self, peer):
        replaced = None
        async with self.room_lock:
            existing = self.peers.get(peer.peer_id)
            if existing is not None and existing is not peer:
                replaced = existing
                self.peers.pop(existing.peer_id, None)
                if existing.in_room and self.room_members.get(existing.peer_id) is existing:
                    await self.leave(existing)
                    await self.broadcast_room()
            self.peers[peer.peer_id] = peer
        if replaced is not None:
            await replaced.close(code=4000, reason='Replaced by new connection')

    async def disconnect(self, peer):
        async with self.room_lock:
            if self.peers.get(peer.peer_id) is peer:
                self.peers.pop(peer.peer_id, None)
            if peer.in_room and self.room_members.get(peer.peer_id) is peer:
                await self.leave(peer)
                await self.broadcast_room()

    async def leave(self, peer):
        if self.room_members.get(peer.peer_id) is peer:
            self.room_members.pop(peer.peer_id, None)
        peer.in_room = False
        peer.media = {}
        if self.room_members:
            await self.broadcast(
                {'type': 'peer_left', 'peer_id': peer.peer_id},
                self.room_members.values(),
            )

    async def join(self, peer, media, notify):
        if peer.in_room:
            existing = [member.summary() for member in self.room_members.values() if member is not peer]
            await peer.deliver({'type': 'room_joined', 'peers': existing})
            return

        existing = list(self.room_members.values())
        self.room_members[peer.peer_id] = peer
        peer.in_room = True
        peer.media = media
        if not existing and notify:
            self.notify_call(peer)
        await peer.deliver({
            'type': 'room_joined',
            'peers': [member.summary() for member in existing],
        })
        await self.broadcast({'type': 'peer_joined', 'peer': peer.summary()}, existing)
        await self.broadcast_room()

    async def update_display_name(self, peer, display_name):
        async with self.room_lock:
            peer.display_name = display_name
            if peer.in_room:
                others = (member for member in self.room_members.values() if member is not peer)
                await self.broadcast({'type': 'peer_updated', 'peer': peer.summary()}, others)
                await self.broadcast_room()

    async def handle_room_event(self, peer, event):
        event_type = event['type']
        async with self.room_lock:
            if event_type == 'room_join':
                notify = event.get('notify', True)
                if type(notify) is not bool:
                    raise ValueError('notify must be a boolean')
                await self.join(peer, media_from(event), notify)
                return
            if not peer.in_room:
                raise ValueError('Join the room first')
            if event_type == 'room_leave':
                await self.leave(peer)
                await self.broadcast_room()
            elif event_type == 'media_state':
                peer.media = media_from(event)
                await self.broadcast(
                    {'type': 'peer_media_state', 'peer_id': peer.peer_id, 'media': peer.media},
                    (member for member in self.room_members.values() if member is not peer),
                )
            else:
                target_id = event.get('target_peer_id')
                if not isinstance(target_id, str) or target_id not in self.room_members:
                    raise ValueError('Target peer must be in the room')
                await self.room_members[target_id].deliver(signal_from(event, peer.peer_id))
