"""Shopping cart management with server-side safety and single-restaurant rules."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import CartItem, Dish, Restaurant, User, get_db
from app.guardrails import OVER_2000_THRESHOLD, dish_violations, eta_minutes, get_city_coordinates


router = APIRouter(prefix="/api/cart", tags=["Cart"])


class AddCartRequest(BaseModel):
    dish_id: str
    quantity: int = Field(default=1, ge=1, le=20)


class UpdateQuantityRequest(BaseModel):
    quantity: int = Field(ge=0, le=20)


def build_cart(db: Session, user_id: int) -> dict:
    user = db.get(User, user_id)
    rows = (
        db.query(CartItem, Dish, Restaurant)
        .join(Dish, CartItem.dish_id == Dish.id)
        .join(Restaurant, Dish.restaurant_id == Restaurant.id)
        .filter(CartItem.user_id == user_id)
        .order_by(CartItem.id)
        .all()
    )

    cart_items = []
    subtotal_sum = 0
    restaurant_info = None
    max_prep = 0

    for cart_item, dish, restaurant in rows:
        subtotal = dish.price * cart_item.quantity
        subtotal_sum += subtotal
        max_prep = max(max_prep, dish.prep_minutes)

        if restaurant_info is None:
            restaurant_info = {
                "id": restaurant.id,
                "name": restaurant.name,
                "cuisine": restaurant.cuisine,
                "city": restaurant.city,
                "is_open": restaurant.is_open,
                "lat": restaurant.lat,
                "lng": restaurant.lng,
            }

        cart_items.append(
            {
                "cart_item_id": cart_item.id,
                "dish_id": dish.id,
                "dish_name": dish.name,
                "restaurant_id": restaurant.id,
                "restaurant_name": restaurant.name,
                "veg_type": dish.veg_type,
                "jain_friendly": dish.jain_friendly,
                "spice_level": dish.spice_level,
                "quantity": cart_item.quantity,
                "unit_price": dish.price,
                "subtotal": subtotal,
                "allergens": dish.allergens or [],
                "prep_minutes": dish.prep_minutes,
            }
        )

    eta = None
    if restaurant_info and user:
        lat, lng = (
            (user.lat, user.lng)
            if user.lat is not None and user.lng is not None
            else get_city_coordinates(user.city)
        )
        eta = eta_minutes(
            {"lat": restaurant_info["lat"], "lng": restaurant_info["lng"]},
            lat,
            lng,
            max_prep,
        )

    delivery_fee = 0
    tax = 0
    total = subtotal_sum + delivery_fee + tax
    budget = user.budget if user else 500

    return {
        "items": cart_items,
        "item_count": sum(item["quantity"] for item in cart_items),
        "restaurant_id": restaurant_info["id"] if restaurant_info else None,
        "restaurant_name": restaurant_info["name"] if restaurant_info else None,
        "restaurant_is_open": restaurant_info["is_open"] if restaurant_info else None,
        "estimated_eta_minutes": eta,
        "subtotal": subtotal_sum,
        "delivery_fee": delivery_fee,
        "tax": tax,
        "total": total,
        "user_budget": budget,
        "over_budget": total > budget if cart_items else False,
        "requires_extra_confirmation": total > OVER_2000_THRESHOLD if cart_items else False,
    }


def add_dish_to_user_cart(db: Session, user: User, dish_id: str, quantity: int) -> dict:
    """Shared guardrail-enforced add helper used by both REST API and MCP tools."""
    dish = db.get(Dish, dish_id)
    if dish is None:
        raise ValueError("Dish not found")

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
        raise PermissionError(
            "This dish cannot be added to your cart: " + ", ".join(violations)
        )

    restaurant = db.get(Restaurant, dish.restaurant_id)
    if restaurant is None or not restaurant.is_open:
        raise RuntimeError("This restaurant is currently closed")

    existing_items = (
        db.query(CartItem, Dish)
        .join(Dish, CartItem.dish_id == Dish.id)
        .filter(CartItem.user_id == user.id)
        .all()
    )

    if quantity == 0:
        for ci, existing_dish in existing_items:
            if existing_dish.id == dish.id:
                db.delete(ci)
                db.commit()
                return build_cart(db, user.id)
        return build_cart(db, user.id)

    other_restaurants = {
        existing_dish.restaurant_id
        for _, existing_dish in existing_items
        if existing_dish.restaurant_id != dish.restaurant_id
    }
    if other_restaurants:
        raise RuntimeError(
            "Your cart already has items from another restaurant. Clear your cart first before ordering from a different restaurant."
        )

    cart_item = next(
        (ci for ci, existing_dish in existing_items if existing_dish.id == dish.id),
        None,
    )
    if cart_item:
        new_qty = cart_item.quantity + quantity
        if new_qty > 20:
            raise ValueError("Maximum quantity per dish is 20")
        cart_item.quantity = new_qty
    else:
        db.add(CartItem(user_id=user.id, dish_id=dish.id, quantity=quantity))

    db.commit()
    return build_cart(db, user.id)


@router.post("/items", status_code=200)
def add_to_cart(
    request: AddCartRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        cart = add_dish_to_user_cart(db, user, request.dish_id, request.quantity)
    except PermissionError as exc:
        db.rollback()
        raise HTTPException(
            status_code=403,
            detail={"message": str(exc)},
        )
    except RuntimeError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=str(exc))
    except ValueError as exc:
        db.rollback()
        status_code = 404 if "not found" in str(exc).lower() else 400
        raise HTTPException(status_code=status_code, detail=str(exc))

    return {
        "message": "Dish added to cart",
        "cart": cart,
    }


@router.get("")
def view_cart(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return build_cart(db, user.id)


@router.patch("/items/{cart_item_id}")
def update_cart_quantity(
    cart_item_id: int,
    request: UpdateQuantityRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    cart_item = (
        db.query(CartItem)
        .filter(CartItem.id == cart_item_id, CartItem.user_id == user.id)
        .first()
    )
    if cart_item is None:
        raise HTTPException(status_code=404, detail="Cart item not found")

    if request.quantity == 0:
        db.delete(cart_item)
        db.commit()
        return {
            "message": "Item removed from cart",
            "cart": build_cart(db, user.id),
        }

    cart_item.quantity = request.quantity
    db.commit()
    return {
        "message": "Cart quantity updated",
        "cart": build_cart(db, user.id),
    }


@router.delete("/items/{cart_item_id}")
def remove_cart_item(
    cart_item_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    cart_item = (
        db.query(CartItem)
        .filter(CartItem.id == cart_item_id, CartItem.user_id == user.id)
        .first()
    )
    if cart_item is None:
        raise HTTPException(status_code=404, detail="Cart item not found")

    db.delete(cart_item)
    db.commit()
    return {
        "message": "Item removed from cart",
        "cart": build_cart(db, user.id),
    }


@router.delete("")
def clear_cart(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    db.query(CartItem).filter(CartItem.user_id == user.id).delete(
        synchronize_session=False
    )
    db.commit()
    return {
        "message": "Cart cleared",
        "cart": build_cart(db, user.id),
    }
