from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # ===== Bot / Admin =====
    BOT_TOKEN: str = ""
    ADMIN_IDS: List[int] = []

    # ===== WebApp =====
    # Публичный URL после деплоя на Render, например https://norman-shop.onrender.com
    WEBAPP_URL: str = "http://localhost:8000"

    # ===== Database =====
    DATABASE_URL: str = "sqlite:///./norman.db"

    # ===== Server =====
    PORT: int = 8000

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    @field_validator("ADMIN_IDS", mode="before")
    @classmethod
    def parse_admin_ids(cls, v):
        # Позволяет задать ADMIN_IDS в .env/Render как "123456789,987654321"
        # либо просто одним числом "123456789" (Render/pydantic может
        # автоматически распознать одиночное число как int, а не строку).
        if isinstance(v, list):
            return v
        if isinstance(v, (int, float)):
            return [int(v)]
        if isinstance(v, str):
            return [int(x.strip()) for x in v.split(",") if x.strip().isdigit()]
        return v

    @field_validator("WEBAPP_URL", mode="before")
    @classmethod
    def strip_trailing_slash(cls, v):
        # Обрезает случайный "/" на конце, чтобы не получалось двойных
        # слэшей в ссылках вида WEBAPP_URL + "/admin" -> ".../admin".
        if isinstance(v, str):
            return v.rstrip("/")
        return v

    @property
    def TELEGRAM_API_BASE(self) -> str:
        return f"https://api.telegram.org/bot{self.BOT_TOKEN}"


settings = Settings()
