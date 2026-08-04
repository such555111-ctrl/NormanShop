import json
from collections import Counter

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from db import get_db
from models import Order
from schemas import AdminStatsOut
from security import get_admin_user

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/stats", response_model=AdminStatsOut, dependencies=[Depends(get_admin_user)])
def get_stats(db: Session = Depends(get_db)):
    orders = db.query(Order).all()

    total_orders = len(orders)
    new_orders = sum(1 for o in orders if o.status == "new")
    total_revenue = sum(o.total or 0 for o in orders if o.status == "done")

    qty_counter: Counter = Counter()
    for o in orders:
        if o.status == "cancelled":
            continue
        try:
            items = json.loads(o.items_json)
        except (ValueError, TypeError):
            items = []
        for i in items:
            title = i.get("title", "")
            qty = i.get("qty", 0) or 0
            if title:
                qty_counter[title] += qty

    best_title, best_qty = ("", 0)
    if qty_counter:
        best_title, best_qty = qty_counter.most_common(1)[0]

    return AdminStatsOut(
        total_revenue=total_revenue,
        total_orders=total_orders,
        new_orders=new_orders,
        best_selling_product=best_title,
        best_selling_qty=best_qty,
    )
