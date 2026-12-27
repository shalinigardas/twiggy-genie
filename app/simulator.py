"""Background order-status lifecycle simulator."""

import asyncio
import logging
from datetime import datetime, timezone

from app.database import Order, SessionLocal


logger = logging.getLogger(__name__)

ORDER_STATUSES = [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
]

SIMULATOR_INTERVAL = 30


def append_status_history(order: Order, new_status: str, note: str | None = None):
    history = list(order.status_history or [])
    entry = {
        "status": new_status,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    if note:
        entry["note"] = note
    history.append(entry)
    order.status_history = history


def advance_active_orders(db=None) -> int:
    """Advance every active order by one lifecycle step."""
    owns_session = db is None
    if owns_session:
        db = SessionLocal()

    try:
        query = db.query(Order).filter(Order.status.in_(ORDER_STATUSES[:-1]))
        if db.bind and db.bind.dialect.name != "sqlite":
            query = query.with_for_update()

        active_orders = query.all()
        for order in active_orders:
            current_index = ORDER_STATUSES.index(order.status)
            previous_status = order.status
            order.status = ORDER_STATUSES[current_index + 1]
            append_status_history(order, order.status, "Order status simulator")
            logger.info(
                "Order %s: %s -> %s",
                order.id,
                previous_status,
                order.status,
            )

        if active_orders:
            db.commit()
        return len(active_orders)

    except Exception:
        db.rollback()
        logger.exception("Order simulator encountered an error")
        return 0
    finally:
        if owns_session:
            db.close()


async def run_order_simulator():
    """Automatically advance active orders every 30 seconds."""
    logger.info("Order simulator started")
    while True:
        try:
            advance_active_orders()
        except Exception:
            logger.exception("Simulator loop error")
        await asyncio.sleep(SIMULATOR_INTERVAL)
