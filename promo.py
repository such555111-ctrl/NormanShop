from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from db import get_db
from models import PromoCode
from schemas import PromoCodeOut, PromoCodeCreate, PromoApplyRequest, PromoApplyResponse
from security import get_admin_user

router = APIRouter(prefix="/api/promo", tags=["promo"])


@router.post("/apply", response_model=PromoApplyResponse)
def apply_promo(payload: PromoApplyRequest, db: Session = Depends(get_db)):
    code = (payload.code or "").strip().upper()
    if not code:
        return PromoApplyResponse(valid=False, message="Введите промокод")

    promo = (
        db.query(PromoCode)
        .filter(PromoCode.code == code, PromoCode.is_active == True)  # noqa: E712
        .first()
    )
    if not promo:
        return PromoApplyResponse(valid=False, message="Промокод не найден или неактивен")

    if promo.discount_type == "percent":
        discount = round(payload.total * (promo.discount_value / 100), 2)
    else:
        discount = promo.discount_value

    discount = min(discount, payload.total)
    new_total = round(payload.total - discount, 2)

    return PromoApplyResponse(
        valid=True,
        message=f"Промокод применён: −{discount:,.0f} ₽".replace(",", " "),
        discount=discount,
        new_total=new_total,
    )


# ===== Admin-only =====
@router.get("", response_model=List[PromoCodeOut], dependencies=[Depends(get_admin_user)])
def list_promo_codes(db: Session = Depends(get_db)):
    return db.query(PromoCode).order_by(PromoCode.created_at.desc()).all()


@router.post("", response_model=PromoCodeOut, dependencies=[Depends(get_admin_user)])
def create_promo_code(payload: PromoCodeCreate, db: Session = Depends(get_db)):
    code = payload.code.strip().upper()
    if not code:
        raise HTTPException(status_code=400, detail="Код не может быть пустым")
    if payload.discount_type not in ("percent", "fixed"):
        raise HTTPException(status_code=400, detail="discount_type must be 'percent' or 'fixed'")

    existing = db.query(PromoCode).filter(PromoCode.code == code).first()
    if existing:
        raise HTTPException(status_code=400, detail="Такой промокод уже существует")

    promo = PromoCode(
        code=code,
        discount_type=payload.discount_type,
        discount_value=payload.discount_value,
        is_active=payload.is_active,
    )
    db.add(promo)
    db.commit()
    db.refresh(promo)
    return promo


@router.delete("/{promo_id}", dependencies=[Depends(get_admin_user)])
def delete_promo_code(promo_id: int, db: Session = Depends(get_db)):
    promo = db.query(PromoCode).filter(PromoCode.id == promo_id).first()
    if promo:
        db.delete(promo)
        db.commit()
    return {"ok": True}
