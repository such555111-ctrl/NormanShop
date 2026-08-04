from sqlalchemy import Column, Integer, String, Float, Text, DateTime, Boolean
from sqlalchemy.sql import func
from db import Base


class Product(Base):
    __tablename__ = "products"

    id = Column(Integer, primary_key=True, index=True)
    category = Column(String, index=True)          # knives | axes | swords
    title = Column(String, nullable=False)
    subtitle = Column(String, default="")
    description = Column(Text, default="")
    price = Column(Float, nullable=False)
    old_price = Column(Float, nullable=True)          # зачёркнутая старая цена (для скидок)
    image_base64 = Column(Text, default="")          # legacy: первое фото, для обратной совместимости
    images_json = Column(Text, default="")           # JSON-массив base64-картинок (до 4 шт.)
    badge = Column(String, default="")                # "" | "hit" | "stock" | "sale"
    included_items = Column(Text, nullable=True)       # "В комплект входит": ножны, сертификат и т.п.
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class Order(Base):
    __tablename__ = "orders"

    id = Column(Integer, primary_key=True, index=True)
    customer_name = Column(String, nullable=False)
    phone = Column(String, nullable=False)
    user_id = Column(String, index=True, default="")   # Telegram ID покупателя (для "Мои заказы")
    tg_user_id = Column(String, default="")            # оставлено для обратной совместимости с bot_notify
    tg_username = Column(String, default="")
    items_json = Column(Text, nullable=False)          # JSON-строка со списком товаров
    total = Column(Float, nullable=False)
    promo_code = Column(String, default="")
    discount = Column(Float, default=0)
    order_type = Column(String, default="cart")        # quick | cart
    status = Column(String, default="new")             # new | processing | shipped | done | cancelled
    comment = Column(Text, nullable=True)               # комментарий клиента к заказу
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class PromoCode(Base):
    __tablename__ = "promo_codes"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String, unique=True, nullable=False, index=True)
    discount_type = Column(String, nullable=False)      # percent | fixed
    discount_value = Column(Float, nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
