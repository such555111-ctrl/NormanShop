import json
from typing import List, Optional

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from db import get_db
from models import Product
from schemas import ProductOut, ProductCreate, ProductUpdate, BADGE_VALUES
from security import get_admin_user

router = APIRouter(prefix="/api/products", tags=["products"])

MAX_IMAGES = 4


def _product_to_out(product: Product) -> ProductOut:
    """Собирает ProductOut из ORM-объекта, разворачивая images_json в список."""
    images: List[str] = []
    if product.images_json:
        try:
            images = json.loads(product.images_json)
        except (ValueError, TypeError):
            images = []
    if not images and product.image_base64:
        # обратная совместимость со старыми товарами (одно фото)
        images = [product.image_base64]

    return ProductOut(
        id=product.id,
        category=product.category,
        title=product.title,
        subtitle=product.subtitle,
        description=product.description,
        price=product.price,
        old_price=product.old_price,
        images=images,
        image_base64=images[0] if images else "",
        badge=product.badge or "",
        included_items=product.included_items or "",
    )


def _apply_payload(product: Product, payload) -> None:
    data = payload.model_dump()
    images = (data.pop("images", None) or [])[:MAX_IMAGES]
    badge = data.pop("badge", "") or ""
    if badge not in BADGE_VALUES:
        badge = ""

    for k, v in data.items():
        setattr(product, k, v)

    product.images_json = json.dumps(images) if images else ""
    product.image_base64 = images[0] if images else ""
    product.badge = badge


@router.get("", response_model=List[ProductOut])
def list_products(category: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(Product)
    if category:
        q = q.filter(Product.category == category)
    items = q.order_by(Product.created_at.desc()).all()
    return [_product_to_out(p) for p in items]


@router.get("/{product_id}", response_model=ProductOut)
def get_product(product_id: int, db: Session = Depends(get_db)):
    product = db.query(Product).filter(Product.id == product_id).first()
    return _product_to_out(product) if product else None


# ===== Admin-only =====
@router.post("", response_model=ProductOut, dependencies=[Depends(get_admin_user)])
def create_product(payload: ProductCreate, db: Session = Depends(get_db)):
    product = Product()
    _apply_payload(product, payload)
    db.add(product)
    db.commit()
    db.refresh(product)
    return _product_to_out(product)


@router.put("/{product_id}", response_model=ProductOut, dependencies=[Depends(get_admin_user)])
def update_product(product_id: int, payload: ProductUpdate, db: Session = Depends(get_db)):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        return None
    _apply_payload(product, payload)
    db.commit()
    db.refresh(product)
    return _product_to_out(product)


@router.delete("/{product_id}", dependencies=[Depends(get_admin_user)])
def delete_product(product_id: int, db: Session = Depends(get_db)):
    product = db.query(Product).filter(Product.id == product_id).first()
    if product:
        db.delete(product)
        db.commit()
    return {"ok": True}
