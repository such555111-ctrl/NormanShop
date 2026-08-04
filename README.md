# NORMAN — Telegram Mini App магазин (плоская структура)

Все файлы лежат в одной папке (без вложенных подпапок) — специально для
удобной загрузки через GitHub на телефоне, где перетаскивание вложенных
папок часто "расплющивается".

## Render.com — настройки сервиса

- **Build Command**: `pip install -r requirements.txt`
- **Start Command**: `uvicorn main:app --host 0.0.0.0 --port $PORT`

## Environment Variables

- `BOT_TOKEN` — токен от @BotFather
- `ADMIN_IDS` — ваш Telegram ID (узнать у @userinfobot), через запятую если админов несколько
- `WEBAPP_URL` — адрес, который выдаст Render после первого деплоя (например https://normanshop.onrender.com)

## Как залить на GitHub с телефона

1. Удалите все файлы, которые уже загружены в репозиторий (Select all → Delete),
   либо создайте новый пустой репозиторий.
2. Add file → Upload files → выберите ВСЕ файлы из этой папки разом
   (они уже без подпапок, поэтому ничего не потеряется при загрузке).
3. Commit changes.
4. На Render: Manual Deploy → Deploy latest commit.

⚠️ Диск бесплатного Render обнуляется при каждом новом деплое — для
сохранения товаров/заказов между деплоями в перспективе стоит перейти
на Render Postgres (бесплатный), просто заменив `DATABASE_URL`.
