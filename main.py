import asyncio
import contextlib

import uvicorn
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware

from sqlalchemy import inspect, text

from db import Base, engine
import products
import orders
import promo
import admin
from config import settings

Base.metadata.create_all(bind=engine)


def _run_light_migrations():
    """
    Лёгкая авто-миграция для уже существующих БД (SQLite/Postgres):
    добавляет новые колонки products.images_json / products.badge,
    если их ещё нет (create_all их не добавляет в существующую таблицу).
    """
    inspector = inspect(engine)
    table_names = inspector.get_table_names()

    if "products" in table_names:
        existing_cols = {c["name"] for c in inspector.get_columns("products")}
        with engine.begin() as conn:
            if "images_json" not in existing_cols:
                conn.execute(text("ALTER TABLE products ADD COLUMN images_json TEXT DEFAULT ''"))
            if "badge" not in existing_cols:
                conn.execute(text("ALTER TABLE products ADD COLUMN badge VARCHAR DEFAULT ''"))

    if "orders" in table_names:
        existing_order_cols = {c["name"] for c in inspector.get_columns("orders")}
        with engine.begin() as conn:
            if "comment" not in existing_order_cols:
                conn.execute(text("ALTER TABLE orders ADD COLUMN comment TEXT"))


_run_light_migrations()

bot_task = None


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Lifespan-событие FastAPI: поднимает aiogram-бота как фоновую задачу
    в ТОМ ЖЕ процессе, что и веб-сервер — один бесплатный Web Service на Render.
    """
    global bot_task
    if settings.BOT_TOKEN:
        from bot import create_bot_and_dispatcher

        bot, dp = create_bot_and_dispatcher()
        bot_task = asyncio.create_task(dp.start_polling(bot))
    else:
        print("[WARN] BOT_TOKEN не задан — бот не запущен, работает только веб-часть API.")
    yield
    if bot_task:
        bot_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await bot_task


app = FastAPI(title="NORMAN Shop API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(products.router)
app.include_router(orders.router)
app.include_router(promo.router)
app.include_router(admin.router)


# ===== Frontend (плоская структура — все файлы лежат в корне проекта) =====
@app.get("/")
def serve_index():
    return FileResponse("index.html")


@app.get("/admin")
def serve_admin():
    return FileResponse("admin.html")


@app.get("/style.css")
def serve_css():
    return FileResponse("style.css")


@app.get("/main.js")
def serve_main_js():
    return FileResponse("main.js")


@app.get("/admin.js")
def serve_admin_js():
    return FileResponse("admin.js")


if __name__ == "__main__":
    # Локальный запуск: python main.py
    # На Render запуск идёт через Procfile — см. README.
    uvicorn.run("main:app", host="0.0.0.0", port=settings.PORT, reload=True)
