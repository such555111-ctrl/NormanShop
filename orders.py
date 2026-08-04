import json
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from db import get_db
from models import Order
from schemas import OrderCreate, OrderOut, OrderStatusUpdate, OrderItem, OrderCancel
from security import get_admin_user
from bot_notify import (
    notify_admins_new_order,
    notify_customer_order_created,
    notify_admins_order_cancelled,
)

router = APIRouter(prefix="/api/orders", tags=["orders"])


def _to_out(order: Order) -> OrderOut:
    return OrderOut(
        id=order.id,
        customer_name=order.customer_name,
        phone=order.phone,
        user_id=order.user_id or order.tg_user_id,
        tg_username=order.tg_username,
        items=[OrderItem(**i) for i in json.loads(order.items_json)],
        total=order.total,
        promo_code=order.promo_code or "",
        discount=order.discount or 0,
        order_type=order.order_type,
        status=order.status,
        comment=order.comment or "",
        created_at=order.created_at.isoformat() if order.created_at else "",
    )


@router.post("", response_model=OrderOut)
async def create_order(payload: OrderCreate, db: Session = Depends(get_db)):
    user_id = payload.user_id or payload.tg_user_id or ""
    order = Order(
        customer_name=payload.customer_name,
        phone=payload.phone,
        user_id=user_id,
        tg_user_id=user_id,
        tg_username=payload.tg_username,
        items_json=json.dumps([i.model_dump() for i in payload.items], ensure_ascii=False),
        total=payload.total,
        promo_code=payload.promo_code or "",
        discount=payload.discount or 0,
        order_type=payload.order_type,
        status="new",
        comment=payload.comment or "",
    )
    db.add(order)
    db.commit()
    db.refresh(order)

    # Уведомления (не блокируют ответ клиенту при сбое Telegram API)
    await notify_admins_new_order(order, payload.items)
    await notify_customer_order_created(order, payload.items)

    return _to_out(order)


# ===== Customer: "Мои заказы" =====
@router.get("/my", response_model=List[OrderOut])
def my_orders(user_id: str, db: Session = Depends(get_db)):
    if not user_id:
        raise HTTPException(status_code=400, detail="user_id required")
    orders = (
        db.query(Order)
        .filter(Order.user_id == user_id)
        .order_by(Order.created_at.desc())
        .all()
    )
    return [_to_out(o) for o in orders]


@router.post("/cancel", response_model=OrderOut)
async def cancel_order(payload: OrderCancel, db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == payload.order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.user_id != payload.user_id:
        raise HTTPException(status_code=403, detail="Not your order")
    if order.status != "new":
        raise HTTPException(status_code=400, detail="Order can no longer be cancelled")

    order.status = "cancelled"
    db.commit()
    db.refresh(order)

    await notify_admins_order_cancelled(order)

    return _to_out(order)


# ===== Admin-only =====
@router.get("", response_model=List[OrderOut], dependencies=[Depends(get_admin_user)])
def list_orders(db: Session = Depends(get_db)):
    orders = db.query(Order).order_by(Order.created_at.desc()).all()
    return [_to_out(o) for o in orders]


@router.patch("/{order_id}/status", response_model=OrderOut, dependencies=[Depends(get_admin_user)])
def update_order_status(order_id: int, payload: OrderStatusUpdate, db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == order_id).first()
    if order:
        order.status = payload.status
        db.commit()
        db.refresh(order)
    return _to_out(order)
