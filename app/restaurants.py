"""Restaurant discovery, filtering, ETA calculation, and menu endpoints."""

from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.auth import get_optional_user
from app.database import Dish, Restaurant, User, get_db
from app.guardrails import (
    CANONICAL_CITIES,
    dish_violations,
    eta_minutes,
    get_city_coordinates,
    public_dish,
    public_restaurant,
)


router = APIRouter(prefix="/api/restaurants", tags=["Restaurants"])

VALID_PREFERENCES = {"all", "veg", "nonveg", "jain", "egg", "both"}


def _user_coords(user: User | None, city: str) -> tuple[float, float]:
    if user and user.lat is not None and user.lng is not None and user.city.strip().lower() == city.strip().lower():
        return user.lat, user.lng
    return get_city_coordinates(city)


def is_dish_allowed(dish: Dish, user: User | None, preference: str = "all") -> bool:
    """Apply authenticated user's profile restrictions first, then browse filters."""
    if user is not None:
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
            return False

    if preference == "veg":
        return dish.veg_type == "veg"
    if preference == "nonveg":
        return dish.veg_type == "nonveg"
    if preference == "egg":
        return dish.veg_type == "egg"
    if preference == "jain":
        return dish.veg_type == "veg" and dish.jain_friendly
    if preference == "both":
        return dish.veg_type in {"veg", "nonveg"}
    return True


def validate_preference(preference: str) -> str:
    cleaned = preference.strip().lower()
    if cleaned not in VALID_PREFERENCES:
        raise HTTPException(
            status_code=400,
            detail="Choose all, veg, nonveg, jain, egg, or both.",
        )
    return cleaned


@router.get("/meta/cities")
def list_cities(db: Session = Depends(get_db)):
    rows = db.query(Restaurant.city).distinct().order_by(Restaurant.city).all()
    cities = [row[0] for row in rows] or CANONICAL_CITIES
    cuisine_rows = db.query(Restaurant.cuisine).distinct().order_by(Restaurant.cuisine).all()
    cuisines = [row[0] for row in cuisine_rows]
    return {"cities": cities, "cuisines": cuisines}


@router.get("")
def search_restaurants(
    city: str = Query(..., min_length=1),
    cuisine: str | None = None,
    search: str | None = None,
    max_price: int | None = Query(default=None, gt=0),
    min_rating: float | None = Query(default=None, ge=0, le=5),
    max_eta_minutes: int | None = Query(default=None, gt=0),
    food_preference: str = Query(default="all"),
    include_closed: bool = Query(default=False),
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    preference = validate_preference(food_preference)
    clean_city = city.strip()
    search_term = (search or "").strip().lower()
    user_lat, user_lng = _user_coords(user, clean_city)

    query = db.query(Restaurant).filter(Restaurant.city.ilike(clean_city))
    if not include_closed:
        query = query.filter(Restaurant.is_open.is_(True))
    if cuisine:
        query = query.filter(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))
    if min_rating is not None:
        query = query.filter(Restaurant.rating >= min_rating)

    restaurants = query.order_by(Restaurant.is_open.desc(), Restaurant.rating.desc()).all()
    if not restaurants:
        return {"count": 0, "city": clean_city, "restaurants": []}

    # Batch-load all dishes for matching restaurants in a single query.
    rest_ids = [r.id for r in restaurants]
    all_dishes = db.query(Dish).filter(Dish.restaurant_id.in_(rest_ids)).all()
    dishes_by_rest: dict[str, list[Dish]] = defaultdict(list)
    for dish in all_dishes:
        dishes_by_rest[dish.restaurant_id].append(dish)

    results = []
    for restaurant in restaurants:
        dishes = dishes_by_rest.get(restaurant.id, [])
        safe_dishes = [
            dish
            for dish in dishes
            if is_dish_allowed(dish, user, preference)
            and (max_price is None or dish.price <= max_price)
        ]

        if search_term:
            name_match = search_term in restaurant.name.lower()
            cuisine_match = search_term in restaurant.cuisine.lower()
            matching_dishes = [d for d in safe_dishes if search_term in d.name.lower()]
            if not name_match and not cuisine_match and not matching_dishes:
                continue
            if matching_dishes and not name_match and not cuisine_match:
                safe_dishes = matching_dishes

        if not safe_dishes:
            continue

        fastest_prep = min(d.prep_minutes for d in safe_dishes)
        eta = eta_minutes(
            {"lat": restaurant.lat, "lng": restaurant.lng},
            user_lat,
            user_lng,
            fastest_prep,
        )
        if max_eta_minutes is not None and eta > max_eta_minutes:
            continue

        results.append(
            {
                **public_restaurant(restaurant.__dict__),
                "open_hours": restaurant.open_hours,
                "estimated_eta_minutes": eta,
                "minimum_matching_dish_price": min(d.price for d in safe_dishes),
                "matching_dish_count": len(safe_dishes),
                "has_jain_options": any(d.jain_friendly for d in safe_dishes),
                "is_pure_veg": bool(dishes) and all(d.veg_type == "veg" for d in dishes),
            }
        )

    return {
        "count": len(results),
        "city": clean_city,
        "restaurants": results,
    }


@router.get("/{restaurant_id}")
def get_restaurant_details(
    restaurant_id: str,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    restaurant = db.get(Restaurant, restaurant_id)
    if restaurant is None:
        raise HTTPException(status_code=404, detail="Restaurant not found")

    user_lat, user_lng = _user_coords(user, restaurant.city)
    dishes = db.query(Dish).filter(Dish.restaurant_id == restaurant_id).all()
    fastest_prep = min((d.prep_minutes for d in dishes), default=20)
    eta = eta_minutes(
        {"lat": restaurant.lat, "lng": restaurant.lng},
        user_lat,
        user_lng,
        fastest_prep,
    )

    return {
        **public_restaurant(restaurant.__dict__),
        "open_hours": restaurant.open_hours,
        "estimated_eta_minutes": eta,
        "dish_count": len(dishes),
        "is_pure_veg": bool(dishes) and all(d.veg_type == "veg" for d in dishes),
    }


@router.get("/{restaurant_id}/menu")
def get_menu(
    restaurant_id: str,
    food_preference: str = Query(default="all"),
    search: str | None = None,
    max_price: int | None = Query(default=None, gt=0),
    max_spice: int | None = Query(default=None, ge=0, le=5),
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    preference = validate_preference(food_preference)
    restaurant = db.get(Restaurant, restaurant_id)
    if restaurant is None:
        raise HTTPException(status_code=404, detail="Restaurant not found")

    user_lat, user_lng = _user_coords(user, restaurant.city)
    dishes = (
        db.query(Dish)
        .filter(Dish.restaurant_id == restaurant_id)
        .order_by(Dish.rating.desc(), Dish.name)
        .all()
    )

    term = (search or "").strip().lower()
    safe_menu = []
    filtered_out_count = 0

    for dish in dishes:
        if not is_dish_allowed(dish, user, preference):
            filtered_out_count += 1
            continue
        if max_price is not None and dish.price > max_price:
            continue
        if max_spice is not None and dish.spice_level > max_spice:
            continue
        if term and term not in dish.name.lower():
            continue

        dish_eta = eta_minutes(
            {"lat": restaurant.lat, "lng": restaurant.lng},
            user_lat,
            user_lng,
            dish.prep_minutes,
        )
        safe_menu.append(
            {
                **public_dish(dish),
                "estimated_eta_minutes": dish_eta,
            }
        )

    fastest_prep = min((d["prep_minutes"] for d in safe_menu), default=20)
    rest_eta = eta_minutes(
        {"lat": restaurant.lat, "lng": restaurant.lng},
        user_lat,
        user_lng,
        fastest_prep,
    )

    return {
        "restaurant": {
            **public_restaurant(restaurant.__dict__),
            "open_hours": restaurant.open_hours,
            "estimated_eta_minutes": rest_eta,
        },
        "menu": safe_menu,
        "hidden_for_profile_count": filtered_out_count if user is not None else 0,
    }
