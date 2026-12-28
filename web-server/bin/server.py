import json
import logging
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from uuid import uuid4

from anyio import CancelScope
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from bin.chat_store import ChatStore
from bin.rooms import ROOM_TYPES, ConnectionHub, Peer
from settings import config


log = logging.getLogger(__name__)


def utc_timestamp():
    return datetime.now(UTC).isoformat().replace('+00:00', 'Z')


@asynccontextmanager
async def lifespan(app):
    app.state.hub = ConnectionHub()
    yield


app = FastAPI(lifespan=lifespan)
app.add_middleware(
    CORSMiddleware, allow_origins=['*'], allow_methods=['*'], allow_headers=['*']
)
store = ChatStore(config)


@app.get('/api/health')
async def health(request: Request):
    hub = request.app.state.hub
    return {
        'status': 'ok',
        'version': config.server_version,
        'participant_count': len(hub.peers),
        'call_participant_count': len(hub.room_members),
    }


@app.get('/api/chat/history')
async def chat_history(limit: int | None = None):
    return {'messages': store.history(limit)}


@app.get('/api/room')
async def room(request: Request):
    return {'room': request.app.state.hub.room_summary()}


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
    hub = websocket.app.state.hub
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
                    display_name = required_text(event, 'display_name').strip()
                    history = store.history()
                    peer = Peer(peer_id, display_name, websocket)
                    await hub.register(peer)
                    await peer.send({
                        'type': 'welcome',
                        'peer_id': peer_id,
                        'history': history,
                        'room': hub.room_summary(),
                    })
                elif peer is None:
                    raise ValueError('Send hello first')
                elif event_type == 'set_display_name':
                    display_name = required_text(event, 'display_name').strip()
                    await hub.update_display_name(peer, display_name)
                    await peer.send({'type': 'display_name_updated', 'display_name': display_name})
                elif event_type == 'chat_send':
                    text = required_text(event, 'text').strip()
                    if len(text) > config.max_message_length:
                        raise ValueError(f'text must be at most {config.max_message_length} characters')
                    record = {
                        'id': str(uuid4()),
                        'sender_id': peer.peer_id,
                        'sender_name': peer.display_name,
                        'text': text,
                        'timestamp': utc_timestamp(),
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
                elif event_type in ROOM_TYPES:
                    await hub.handle_room_event(peer, event)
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
        if peer is not None:
            with CancelScope(shield=True):
                await hub.disconnect(peer)
