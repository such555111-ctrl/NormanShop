import httpx

from config import settings


async def send_telegram_message(chat_id: str | int, text: str, parse_mode: str = "HTML"):
    if not chat_id:
        return
    async with httpx.AsyncClient(timeout=10) as client:
        try:
            await client.post(
                f"{settings.TELEGRAM_API_BASE}/sendMessage",
                json={"chat_id": chat_id, "text": text, "parse_mode": parse_mode},
            )
        except httpx.HTTPError:
            pass  # не роняем запрос заказа из-за сбоя уведомления


def _format_items(items) -> str:
    lines = [f"• {i.title} × {i.qty} — {i.price * i.qty:,.0f} ₽".replace(",", " ") for i in items]
    return "\n".join(lines)


async def notify_admins_new_order(order, items):
    comment_line = f"\n📝 Комментарий: {order.comment}\n" if getattr(order, "comment", "") else ""
    text = (
        f"🪓 <b>Новый заказ #{order.id}</b>\n\n"
        f"👤 Имя: {order.customer_name}\n"
        f"📞 Телефон: {order.phone}\n"
        f"💬 Username: @{order.tg_username or '—'}\n"
        f"{comment_line}\n"
        f"<b>Состав заказа:</b>\n{_format_items(items)}\n\n"
        f"💰 <b>Итого: {order.total:,.0f} ₽</b>".replace(",", " ")
    )
    for admin_id in settings.ADMIN_IDS:
        await send_telegram_message(admin_id, text)


async def notify_admins_order_cancelled(order):
    text = (
        f"⚠️ <b>Заказ #{order.id} отменён клиентом</b>\n\n"
        f"👤 Имя: {order.customer_name}\n"
        f"📞 Телефон: {order.phone}\n"
        f"💰 Сумма: {order.total:,.0f} ₽".replace(",", " ")
    )
    for admin_id in settings.ADMIN_IDS:
        await send_telegram_message(admin_id, text)


async def notify_customer_order_created(order, items):
    text = (
        f"Спасибо за заказ, {order.customer_name}! 🪓\n\n"
        f"<b>Ваш заказ #{order.id}</b>\n{_format_items(items)}\n\n"
        f"💰 Сумма: {order.total:,.0f} ₽\n\n".replace(",", " ") +
        "Способ и стоимость доставки обсуждаются с менеджером после оформления.\n"
        "Наш менеджер свяжется с вами в ближайшее время."
    )
    await send_telegram_message(order.tg_user_id, text)
