import asyncio
import json
import os
from collections import deque


def encode_record(record):
    return json.dumps(record, ensure_ascii=False, allow_nan=False).encode('utf-8')


class ChatStore:
    def __init__(self, config):
        self.config = config
        self.lock = asyncio.Lock()

    async def append(self, record):
        line = encode_record(record) + b'\n'
        async with self.lock:
            log_path = self.config.chat_log_path
            os.makedirs(os.path.dirname(log_path) or '.', exist_ok=True)
            with open(log_path, 'a+b') as chat_log:
                if chat_log.tell():
                    chat_log.seek(-1, os.SEEK_END)
                    if chat_log.read(1) != b'\n':
                        chat_log.write(b'\n')
                chat_log.write(line)
                chat_log.flush()

    def history(self, limit=None):
        limit = self.config.history_limit if limit is None else limit
        records = deque(maxlen=max(1, min(limit, 500)))
        try:
            with open(self.config.chat_log_path, 'rb') as chat_log:
                for line in chat_log:
                    try:
                        record = json.loads(line.decode('utf-8'))
                        if isinstance(record, dict):
                            encode_record(record)
                            records.append(record)
                    except (ValueError, RecursionError):
                        continue
        except FileNotFoundError:
            return []
        return list(records)
