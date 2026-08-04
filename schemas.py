from pydantic import BaseModel
from typing import List, Optional

# Допустимые значения бейджа товара
BADGE_VALUES = {"", "hit", "stock", "sale"}


# ===== Product =====
class ProductBase(BaseModel):
    category: str
    title: str
    subtitle: Optional[str] = ""
    description: Optional[str] = ""
    price: float
    old_price: Optional[float] = None
    images: Optional[List[str]] = []   # до 4 картинок в base64 (data:image/...;base64,...)
    badge: Optional[str] = ""          # "" | "hit" | "stock" | "sale"
    included_items: Optional[str] = "" # "В комплект входит": ножны, сертификат и т.п.


class ProductCreate(ProductBase):
    pass


class ProductUpdate(ProductBase):
    pass


class ProductOut(BaseModel):
    id: int
    category: str
    title: str
    subtitle: Optional[str] = ""
    description: Optional[str] = ""
    price: float
    old_price: Optional[float] = None
    images: List[str] = []
    image_base64: Optional[str] = ""   # legacy-поле, первое фото (для обратной совместимости)
    badge: Optional[str] = ""
    included_items: Optional[str] = "" # "В комплект входит": ножны, сертификат и т.п.

    class Config:
        from_attributes = True


# ===== Order =====
class OrderItem(BaseModel):
    product_id: int
    title: str
    price: float
    qty: int


class OrderCreate(BaseModel):
    customer_name: str
    phone: str
    user_id: Optional[str] = ""
    tg_user_id: Optional[str] = ""
    tg_username: Optional[str] = ""
    items: List[OrderItem]
    total: float
    promo_code: Optional[str] = ""
    discount: Optional[float] = 0
    order_type: str = "cart"   # quick | cart
    comment: Optional[str] = ""   # комментарий к заказу (гравировка, доставка и т.д.)


class OrderStatusUpdate(BaseModel):
    status: str  # new | processing | shipped | done | cancelled


class OrderCancel(BaseModel):
    order_id: int
    user_id: str


class OrderOut(BaseModel):
    id: int
    customer_name: str
    phone: str
    user_id: Optional[str] = ""
    tg_username: Optional[str] = ""
    items: List[OrderItem]
    total: float
    promo_code: Optional[str] = ""
    discount: Optional[float] = 0
    order_type: str
    status: str
    comment: Optional[str] = ""
    created_at: str

    class Config:
        from_attributes = True


# ===== Admin analytics =====
class AdminStatsOut(BaseModel):
    total_revenue: float = 0
    total_orders: int = 0
    new_orders: int = 0
    best_selling_product: str = ""
    best_selling_qty: int = 0


# ===== Promo codes =====
class PromoCodeBase(BaseModel):
    code: str
    discount_type: str   # percent | fixed
    discount_value: float
    is_active: bool = True


class PromoCodeCreate(PromoCodeBase):
    pass


class PromoCodeOut(PromoCodeBase):
    id: int

    class Config:
        from_attributes = True


class PromoApplyRequest(BaseModel):
    code: str
    total: float


class PromoApplyResponse(BaseModel):
    valid: bool
    message: str = ""
    discount: float = 0
    new_total: float = 0
