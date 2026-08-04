import hashlib
import hmac
import json
from urllib.parse import parse_qsl

from fastapi import Header, HTTPException, status

from config import settings


def _validate_init_data(init_data: str) -> dict:
    """
    Проверяет подпись initData, присланной Telegram WebApp,
    по алгоритму из документации Telegram.
    Возвращает распарсенные данные (включая 'user') либо кидает исключение.
    """
    if not init_data:
        raise HTTPException(status_code=401, detail="Missing init data")

    parsed = dict(parse_qsl(init_data, strict_parsing=True))
    received_hash = parsed.pop("hash", None)
    if not received_hash:
        raise HTTPException(status_code=401, detail="Invalid init data")

    data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(parsed.items()))

    secret_key = hmac.new(b"WebAppData", settings.BOT_TOKEN.encode(), hashlib.sha256).digest()
    computed_hash = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()

    if computed_hash != received_hash:
        raise HTTPException(status_code=401, detail="Init data signature mismatch")

    if "user" in parsed:
        parsed["user"] = json.loads(parsed["user"])

    return parsed


def get_admin_user(x_telegram_init_data: str = Header(default="")):
    """
    Dependency для защиты admin-эндпоинтов.
    Ожидает заголовок X-Telegram-Init-Data со строкой initData из tg.initData.
    """
    data = _validate_init_data(x_telegram_init_data)
    user = data.get("user")
    if not user or int(user.get("id", 0)) not in settings.ADMIN_IDS:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not an admin")
    return user
