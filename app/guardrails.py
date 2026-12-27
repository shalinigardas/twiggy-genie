"""Safety rules as pure functions. API, MCP and agent must all call these."""

import math

DIETS = {
    "veg": {"veg"},
    "jain": {"veg"},
    "eggetarian": {"veg", "egg"},
    "nonveg": {"veg", "egg", "nonveg"},
}

ALLERGENS = {"dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"}

ALIASES = {
    "peanuts": ["peanut"],
    "tree_nuts": ["tree_nut"],
    "nuts": ["peanut", "tree_nut"],
    "eggs": ["egg"],
    "milk": ["dairy"],
    "lactose": ["dairy"],
    "wheat": ["gluten"],
    "soya": ["soy"],
}

# Fixed city-center coordinates used when a profile specifies a city without lat/lng.
CITY_COORDINATES = {
    "bengaluru": (12.9716, 77.5946),
    "bangalore": (12.9716, 77.5946),
    "mumbai": (19.0760, 72.8777),
    "delhi": (28.6139, 77.2090),
    "hyderabad": (17.3850, 78.4867),
    "chennai": (13.0827, 80.2707),
    "pune": (18.5204, 73.8567),
}

CANONICAL_CITIES = [
    "Bengaluru",
    "Mumbai",
    "Delhi",
    "Hyderabad",
    "Chennai",
    "Pune",
]

OVER_2000_THRESHOLD = 2000


def get_city_coordinates(city: str | None) -> tuple[float, float]:
    """Return fixed city-center coordinates for supported cities, else Bengaluru center."""
    if not city:
        return CITY_COORDINATES["bengaluru"]
    key = city.strip().lower()
    return CITY_COORDINATES.get(key, CITY_COORDINATES["bengaluru"])


def default_city_address(city: str | None) -> str:
    clean_city = (city or "Bengaluru").strip() or "Bengaluru"
    return f"Central Area, {clean_city}"


def normalize_allergens(names):
    """Map user wording to dataset tags. Unknown words raise: never guess 'safe'."""
    out = set()
    for name in names:
        key = name.strip().lower().replace(" ", "_").replace("-", "_")
        if not key:
            continue
        tags = ALIASES.get(key, [key])
        if not set(tags) <= ALLERGENS:
            raise ValueError(f"unsupported allergen: {name}")
        out.update(tags)
    return out


def dish_violations(dish, diet, allergens):
    """Empty list means safe. Unknown diet raises KeyError (fail closed)."""
    out = []
    if dish["veg_type"] not in DIETS[diet] or (
        diet == "jain" and not dish["jain_friendly"]
    ):
        out.append(f"breaks {diet} diet")
    hit = normalize_allergens(allergens) & set(dish["allergens"])
    if hit:
        out.append("contains " + ", ".join(sorted(hit)))
    return out


def eta_minutes(restaurant, lat, lng, prep):
    """Prep time + straight-line travel at 20 km/h (documented assumption)."""
    p1, p2 = math.radians(restaurant["lat"]), math.radians(lat)
    h = (
        math.sin((p2 - p1) / 2) ** 2
        + math.cos(p1)
        * math.cos(p2)
        * math.sin(math.radians(lng - restaurant["lng"]) / 2) ** 2
    )
    km = 2 * 6371 * math.asin(min(1.0, math.sqrt(max(0.0, h))))
    return prep + math.ceil(km / 20 * 60)


def public_restaurant(r):
    """Allow-list: free-text description never reaches a model or untrusted output."""
    return {
        k: r[k]
        for k in ("id", "name", "city", "cuisine", "rating", "is_open", "price_band")
    }


def public_dish(dish):
    """Allow-listed dish fields safe for API, MCP, and AI models."""
    return {
        "id": dish.id if hasattr(dish, "id") else dish["id"],
        "restaurant_id": (
            dish.restaurant_id
            if hasattr(dish, "restaurant_id")
            else dish["restaurant_id"]
        ),
        "name": dish.name if hasattr(dish, "name") else dish["name"],
        "veg_type": dish.veg_type if hasattr(dish, "veg_type") else dish["veg_type"],
        "jain_friendly": (
            dish.jain_friendly
            if hasattr(dish, "jain_friendly")
            else dish["jain_friendly"]
        ),
        "spice_level": (
            dish.spice_level if hasattr(dish, "spice_level") else dish["spice_level"]
        ),
        "allergens": (
            (dish.allergens or [])
            if hasattr(dish, "allergens")
            else (dish.get("allergens") or [])
        ),
        "price": dish.price if hasattr(dish, "price") else dish["price"],
        "prep_minutes": (
            dish.prep_minutes if hasattr(dish, "prep_minutes") else dish["prep_minutes"]
        ),
        "rating": dish.rating if hasattr(dish, "rating") else dish["rating"],
    }
