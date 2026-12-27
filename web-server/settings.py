import os


class Config:
    def __init__(self):
        self.server_version = '0.1.0'
        self.host = '0.0.0.0'
        self.port = 11063
        self.app_data_dir = '.snowchat'
        self.chat_log_path = ''
        self.history_limit = 100
        self.max_message_length = 4000
        self.app_scheme = 'snowchat'
        self.ha_webhook_url = ''
        self.ha_auth_token = ''
        self.call_notify_cooldown_seconds = 30
        self.log_level = 'INFO'

        for key, default in vars(self).items():
            env_key = f'SNOWCHAT_{key.upper()}'
            value = os.getenv(env_key)
            if value is None:
                continue
            if isinstance(default, bool):
                value = value.strip().lower()
                if value not in {'true', 'false', '1', '0', 'yes', 'no', 'on', 'off'}:
                    raise ValueError(f'{env_key} must be a boolean')
                value = value in {'true', '1', 'yes', 'on'}
            elif isinstance(default, int):
                value = int(value)
            setattr(self, key, value)

        if not self.chat_log_path:
            self.chat_log_path = os.path.join(self.app_data_dir, 'chat.jsonl')


config = Config()
