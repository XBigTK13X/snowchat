import asyncio
import json
import logging
from dataclasses import dataclass, field
from datetime import UTC, datetime
from uuid import uuid4

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from bin.chat_store import ChatStore
from settings import config


log = logging.getLogger(__name__)


@dataclass
class Peer:
    peer_id: str
    display_name: str
    websocket: WebSocket
    send_lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    async def send(self, payload):
        async with self.send_lock:
            await self.websocket.send_json(payload)


class ConnectionHub:
    def __init__(self):
        self.peers: dict[str, Peer] = {}
        self.rooms: dict[str, dict] = {}

    def room_summaries(self):
        return [
            {'room_id': room_id, 'participant_count': len(members)}
            for room_id, members in self.rooms.items()
            if members
        ]

    def remove(self, peer):
        if peer is not None and self.peers.get(peer.peer_id) is peer:
            del self.peers[peer.peer_id]

    async def broadcast(self, payload):
        async def send(peer):
            try:
                await peer.send(payload)
            except (WebSocketDisconnect, OSError, RuntimeError):
                self.remove(peer)

        await asyncio.gather(*(send(peer) for peer in self.peers.values()))


app = FastAPI()
app.add_middleware(
    CORSMiddleware, allow_origins=['*'], allow_methods=['*'], allow_headers=['*']
)
store = ChatStore(config)
hub = ConnectionHub()


@app.get('/api/health')
async def health():
    return {
        'status': 'ok',
        'version': config.server_version,
        'room_count': len(hub.room_summaries()),
        'participant_count': len(hub.peers),
    }


@app.get('/api/chat/history')
async def chat_history(limit: int | None = None):
    return {'messages': store.history(limit)}


@app.get('/api/rooms')
async def rooms():
    return {'rooms': hub.room_summaries()}


def required_text(event, key):
    value = event.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f'{key} must be a non-empty string')
    value.encode('utf-8')
    return value


def reject_constant(value):
    raise ValueError(f'Invalid JSON constant: {value}')


async def receive_event(websocket):
    frame = await websocket.receive()
    if frame['type'] == 'websocket.disconnect':
        raise WebSocketDisconnect(frame['code'])
    try:
        data = frame.get('text')
        if data is None:
            data = frame['bytes'].decode('utf-8')
        event = json.loads(data, parse_constant=reject_constant)
    except (ValueError, RecursionError):
        raise ValueError('Invalid JSON') from None
    if not isinstance(event, dict) or not isinstance(event.get('type'), str):
        raise ValueError('Expected a JSON object with a type string')
    return event


@app.websocket('/api/ws')
@app.websocket('/ws')
async def chat_socket(websocket: WebSocket):
    await websocket.accept()
    peer = None
    try:
        while True:
            try:
                event = await receive_event(websocket)
                event_type = event['type']
                if event_type == 'hello':
                    if peer is not None:
                        raise ValueError('Already connected')
                    peer_id = required_text(event, 'peer_id')
                    display_name = required_text(event, 'display_name')
                    if peer_id in hub.peers:
                        raise ValueError('Peer ID already connected')
                    history = store.history()
                    peer = Peer(peer_id, display_name, websocket)
                    hub.peers[peer_id] = peer
                    await peer.send({
                        'type': 'welcome',
                        'peer_id': peer_id,
                        'history': history,
                        'rooms': hub.room_summaries(),
                    })
                elif peer is None:
                    raise ValueError('Send hello first')
                elif event_type == 'chat_send':
                    text = required_text(event, 'text').strip()
                    if len(text) > config.max_message_length:
                        raise ValueError(f'text must be at most {config.max_message_length} characters')
                    record = {
                        'id': str(uuid4()),
                        'sender_id': peer.peer_id,
                        'sender_name': peer.display_name,
                        'text': text,
                        'timestamp': datetime.now(UTC).isoformat().replace('+00:00', 'Z'),
                    }
                    try:
                        await store.append(record)
                    except OSError:
                        log.exception('Could not append chat message')
                        await peer.send({
                            'type': 'error',
                            'code': 'storage_error',
                            'message': 'Unable to save chat message',
                        })
                        continue
                    await hub.broadcast({'type': 'chat_message', 'message': record})
                elif event_type == 'chat_history':
                    limit = event.get('limit', config.history_limit)
                    if type(limit) is not int:
                        raise ValueError('limit must be an integer')
                    await peer.send({'type': 'chat_history', 'messages': store.history(limit)})
                elif event_type == 'ping':
                    await peer.send({'type': 'pong'})
                else:
                    raise ValueError('Unknown message type')
            except ValueError as error:
                payload = {'type': 'error', 'code': 'invalid_message', 'message': str(error)}
                if peer is None:
                    await websocket.send_json(payload)
                else:
                    await peer.send(payload)
    except (WebSocketDisconnect, OSError):
        pass
    finally:
        hub.remove(peer)
