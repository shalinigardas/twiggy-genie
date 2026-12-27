
"""Secure order previews and one-time confirmations stored in Neon."""

import hashlib
import json
import secrets
import time

from sqlalchemy import Boolean, Float, ForeignKey, Integer, String, update
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.database import Base


TTL = 300  # Confirmation expires after 5 minutes


class Confirmation(Base):
    __tablename__ = "confirmations"

    id_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"), nullable=False, index=True
    )
    cart_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    expires: Mapped[float] = mapped_column(Float, nullable=False)
    used: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


def _hash(value):
    if isinstance(value, str):
        raw = value
    else:
        raw = json.dumps(value, sort_keys=True, separators=(",", ":"))

    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def issue(db: Session, user_id: int, cart: dict, now=None) -> str:
    """Create a confirmation for one exact cart snapshot."""

    current_time = time.time() if now is None else now
    confirmation_id = secrets.token_urlsafe(24)

    db.query(Confirmation).filter(
        Confirmation.user_id == user_id,
        Confirmation.used.is_(False),
    ).delete(synchronize_session=False)

    confirmation = Confirmation(
        id_hash=_hash(confirmation_id),
        user_id=user_id,
        cart_hash=_hash(cart),
        expires=current_time + TTL,
        used=False,
    )

    db.add(confirmation)
    db.flush()

    return confirmation_id


def consume(
    db: Session,
    confirmation_id: str,
    user_id: int,
    cart: dict,
    now=None,
) -> bool:
    """Atomically consume a valid confirmation inside the caller's transaction."""

    current_time = time.time() if now is None else now

    result = db.execute(
        update(Confirmation)
        .where(
            Confirmation.id_hash == _hash(confirmation_id),
            Confirmation.user_id == user_id,
            Confirmation.cart_hash == _hash(cart),
            Confirmation.used.is_(False),
            Confirmation.expires > current_time,
        )
        .values(used=True)
        .execution_options(synchronize_session=False)
    )

    return result.rowcount == 1
