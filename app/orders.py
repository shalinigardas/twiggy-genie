"""Order preview, confirmation-gated placement, tracking, SSE stream, and cancellation."""

import asyncio
import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.auth import authenticate_token, get_current_user
from app.confirm import TTL, consume, issue
from app.database import (
    CartItem,
    Dish,
    Order,
    OrderItem,
    Restaurant,
    SessionLocal,
    User,
    get_db,
)
from app.guardrails import (
    OVER_2000_THRESHOLD,
    dish_violations,
    eta_minutes,
    get_city_coordinates,
)
from app.simulator import ORDER_STATUSES, append_status_history


router = APIRouter(prefix="/api/orders", tags=["Orders"])


def _format_dt(value):
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.isoformat()
    return str(value)


def get_cart_snapshot(db: Session, user: User) -> dict:
    """Build and validate a complete, safe order snapshot."""
    rows = (
        db.query(CartItem, Dish, Restaurant)
        .join(Dish, CartItem.dish_id == Dish.id)
        .join(Restaurant, Dish.restaurant_id == Restaurant.id)
        .filter(CartItem.user_id == user.id)
        .order_by(CartItem.id)
        .all()
    )

    if not rows:
        raise ValueError("Your cart is empty")

    restaurant_ids = {restaurant.id for _, _, restaurant in rows}
    if len(restaurant_ids) != 1:
        raise ValueError("Your cart must contain dishes from one restaurant")

    restaurant = rows[0][2]
    if not restaurant.is_open:
        raise ValueError("The restaurant is currently closed")

    if not user.address or not user.address.strip():
        raise ValueError("Please add a delivery address to your profile")

    items = []
    total = 0
    max_prep = 0

    for cart_item, dish, _ in rows:
        violations = dish_violations(
            {
                "veg_type": dish.veg_type,
                "jain_friendly": dish.jain_friendly,
                "allergens": dish.allergens or [],
            },
            user.diet,
            user.allergens or [],
        )
        if violations:
            raise ValueError(
                f"{dish.name} is not safe for your profile: " + ", ".join(violations)
            )
        if cart_item.quantity < 1 or cart_item.quantity > 20:
            raise ValueError("Invalid quantity in cart")

        subtotal = dish.price * cart_item.quantity
        total += subtotal
        max_prep = max(max_prep, dish.prep_minutes)

        items.append(
            {
                "dish_id": dish.id,
                "dish_name": dish.name,
                "quantity": cart_item.quantity,
                "unit_price": dish.price,
                "subtotal": subtotal,
            }
        )

    lat, lng = (
        (user.lat, user.lng)
        if user.lat is not None and user.lng is not None
        else get_city_coordinates(user.city)
    )
    est_eta = eta_minutes(
        {"lat": restaurant.lat, "lng": restaurant.lng},
        lat,
        lng,
        max_prep,
    )

    return {
        "restaurant_id": restaurant.id,
        "restaurant_name": restaurant.name,
        "delivery_address": user.address.strip(),
        "items": items,
        "subtotal": total,
        "delivery_fee": 0,
        "tax": 0,
        "total": total,
        "eta_minutes": est_eta,
        "over_budget": total > (user.budget or 500),
        "user_budget": user.budget or 500,
    }


def serialize_order(db: Session, order: Order) -> dict:
    restaurant = db.get(Restaurant, order.restaurant_id)
    items = db.query(OrderItem).filter(OrderItem.order_id == order.id).all()
    history = order.status_history or [
        {"status": order.status, "timestamp": _format_dt(order.created_at)}
    ]
    return {
        "order_id": order.id,
        "restaurant_id": order.restaurant_id,
        "restaurant_name": restaurant.name if restaurant else order.restaurant_id,
        "restaurant_cuisine": restaurant.cuisine if restaurant else "",
        "status": order.status,
        "total": order.total,
        "delivery_address": order.delivery_address,
        "eta_minutes": order.eta_minutes,
        "status_history": history,
        "created_at": _format_dt(order.created_at),
        "items": [
            {
                "dish_id": item.dish_id,
                "dish_name": item.dish_name,
                "quantity": item.quantity,
                "unit_price": item.unit_price,
                "subtotal": item.unit_price * item.quantity,
            }
            for item in items
        ],
    }


class PreviewRequest(BaseModel):
    acknowledge_over_2000: bool = False
    acknowledged_total: int | None = None


class PlaceOrderRequest(BaseModel):
    confirmation_id: str


@router.post("/preview")
def preview_order(
    request: PreviewRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        snapshot = get_cart_snapshot(db, user)

        is_over_2000 = snapshot["total"] > OVER_2000_THRESHOLD
        exact_total_acked = (
            request.acknowledged_total is not None
            and request.acknowledged_total == snapshot["total"]
        )
        if is_over_2000 and not (request.acknowledge_over_2000 or exact_total_acked):
            return {
                "requires_extra_confirmation": True,
                "message": (
                    f"Your order total is ₹{snapshot['total']}, which exceeds ₹2,000. "
                    "Please explicitly acknowledge this amount to proceed."
                ),
                "total": snapshot["total"],
                "order_preview": snapshot,
            }

        confirmation_id = issue(db, user.id, snapshot)
        db.commit()

        return {
            "message": "Review your order and confirm before placing it.",
            "confirmation_id": confirmation_id,
            "expires_in_seconds": TTL,
            "order_preview": snapshot,
            "over_budget_warning": (
                f"Note: This order (₹{snapshot['total']}) exceeds your saved budget of ₹{snapshot['user_budget']}."
                if snapshot["over_budget"]
                else None
            ),
        }
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/place")
def place_order(
    request: PlaceOrderRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        snapshot = get_cart_snapshot(db, user)

        valid = consume(db, request.confirmation_id, user.id, snapshot)
        if not valid:
            db.rollback()
            raise HTTPException(
                status_code=400,
                detail="Confirmation is invalid, expired, already used, or your cart changed. Preview again.",
            )

        now_iso = datetime.now(timezone.utc).isoformat()
        order = Order(
            user_id=user.id,
            restaurant_id=snapshot["restaurant_id"],
            status="PLACED",
            total=snapshot["total"],
            delivery_address=snapshot["delivery_address"],
            eta_minutes=snapshot["eta_minutes"],
            status_history=[
                {"status": "PLACED", "timestamp": now_iso, "note": "Order placed"}
            ],
        )
        db.add(order)
        db.flush()

        for item in snapshot["items"]:
            db.add(
                OrderItem(
                    order_id=order.id,
                    dish_id=item["dish_id"],
                    dish_name=item["dish_name"],
                    quantity=item["quantity"],
                    unit_price=item["unit_price"],
                )
            )

        db.query(CartItem).filter(CartItem.user_id == user.id).delete(
            synchronize_session=False
        )
        db.commit()
        db.refresh(order)

        return {
            "message": "Order placed successfully",
            **serialize_order(db, order),
        }
    except HTTPException:
        db.rollback()
        raise
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception:
        db.rollback()
        raise


@router.get("")
def get_my_orders(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    orders = (
        db.query(Order)
        .filter(Order.user_id == user.id)
        .order_by(Order.created_at.desc(), Order.id.desc())
        .all()
    )
    return {
        "count": len(orders),
        "orders": [serialize_order(db, order) for order in orders],
    }


@router.get("/{order_id}")
def track_order(
    order_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = (
        db.query(Order)
        .filter(Order.id == order_id, Order.user_id == user.id)
        .first()
    )
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")
    return serialize_order(db, order)


@router.get("/{order_id}/events")
async def stream_order_events(
    order_id: int,
    token: str = Query(..., min_length=1),
):
    """SSE stream pushing real-time order status updates to the client."""
    db = SessionLocal()
    try:
        user = authenticate_token(token, db)
        order = (
            db.query(Order)
            .filter(Order.id == order_id, Order.user_id == user.id)
            .first()
        )
        if order is None:
            raise HTTPException(status_code=404, detail="Order not found")
        user_id = user.id
    finally:
        db.close()

    async def event_generator():
        last_status = None
        for _ in range(60):  # up to ~5 minutes per stream
            session = SessionLocal()
            try:
                current = (
                    session.query(Order)
                    .filter(Order.id == order_id, Order.user_id == user_id)
                    .first()
                )
                if current is None:
                    break
                payload = serialize_order(session, current)
            finally:
                session.close()

            if payload["status"] != last_status:
                last_status = payload["status"]
                yield f"data: {json.dumps(payload)}\n\n"

            if last_status in {"DELIVERED", "CANCELLED"}:
                break
            await asyncio.sleep(5)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/{order_id}/cancel")
def cancel_order(
    order_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = (
        db.query(Order)
        .filter(Order.id == order_id, Order.user_id == user.id)
        .first()
    )
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")

    if order.status not in {"PLACED", "ACCEPTED"}:
        raise HTTPException(
            status_code=400,
            detail="This order can no longer be cancelled",
        )

    order.status = "CANCELLED"
    append_status_history(order, "CANCELLED", "Cancelled by customer")
    db.commit()
    db.refresh(order)

    return {
        "message": "Order cancelled successfully",
        **serialize_order(db, order),
    }


@router.post("/{order_id}/advance")
def advance_order(
    order_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Advance an order one lifecycle step (for demo/testing)."""
    order = (
        db.query(Order)
        .filter(Order.id == order_id, Order.user_id == user.id)
        .first()
    )
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")

    if order.status not in ORDER_STATUSES[:-1]:
        raise HTTPException(
            status_code=400,
            detail="Order cannot advance from its current status",
        )

    current_index = ORDER_STATUSES.index(order.status)
    order.status = ORDER_STATUSES[current_index + 1]
    append_status_history(order, order.status, "Advanced status")
    db.commit()
    db.refresh(order)

    return serialize_order(db, order)
