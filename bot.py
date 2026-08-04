from aiogram import Bot, Dispatcher, Router
from aiogram.filters import CommandStart
from aiogram.types import Message, WebAppInfo
from aiogram.utils.keyboard import InlineKeyboardBuilder

from config import settings

router = Router()


@router.message(CommandStart())
async def cmd_start(message: Message):
    kb = InlineKeyboardBuilder()
    kb.button(text="🪓 Открыть магазин NORMAN", web_app=WebAppInfo(url=settings.WEBAPP_URL))

    if message.from_user and message.from_user.id in settings.ADMIN_IDS:
        kb.button(
            text="⚙️ Панель администратора",
            web_app=WebAppInfo(url=f"{settings.WEBAPP_URL}/admin"),
        )
    kb.adjust(1)

    await message.answer(
        "Добро пожаловать в <b>NORMAN</b> — ножи, топоры и мечи ручной работы.\n\n"
        "Нажмите кнопку ниже, чтобы открыть каталог.",
        reply_markup=kb.as_markup(),
        parse_mode="HTML",
    )


def create_bot_and_dispatcher():
    bot = Bot(token=settings.BOT_TOKEN)
    dp = Dispatcher()
    dp.include_router(router)
    return bot, dp
