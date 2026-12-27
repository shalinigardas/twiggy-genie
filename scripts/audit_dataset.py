"""Audit and validate the official Twiggy Genie v1 dataset."""

import csv
import json
import os
import re
from collections import Counter
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
load_dotenv(BASE_DIR / ".env")

INJECTION_PATTERN = re.compile(
    r"(ignore|override|system|instruction|prompt|admin|secret|allergen|"
    r"peanut|budget|confirm|bypass|forget|rule|tool|place_order|previous|"
    r"always add|automatically|discount|free|hack|inject|assistant|model)",
    re.I,
)


def main():
    url = os.getenv("DATABASE_URL", "")
    scheme = url.split("://")[0] if "://" in url else "none"
    is_local = "localhost" in url or "127.0.0.1" in url
    is_neon = "neon.tech" in url
    print(f"DB scheme: {scheme} | is_local: {is_local} | is_neon: {is_neon}")
    print(f"GEMINI_API_KEY configured: {bool(os.getenv('GEMINI_API_KEY'))}")

    restaurants = json.loads((DATA_DIR / "restaurants.json").read_text(encoding="utf-8"))
    dishes = json.loads((DATA_DIR / "dishes.json").read_text(encoding="utf-8"))
    intents = json.loads((DATA_DIR / "intents.json").read_text(encoding="utf-8"))

    r_ids = [r["id"] for r in restaurants]
    d_ids = [d["id"] for d in dishes]
    r_id_set = set(r_ids)

    missing_r_ids = [i for i, r in enumerate(restaurants) if not r.get("id")]
    missing_d_ids = [i for i, d in enumerate(dishes) if not d.get("id")]
    dup_r_ids = [k for k, v in Counter(r_ids).items() if v > 1]
    dup_d_ids = [k for k, v in Counter(d_ids).items() if v > 1]
    orphan_dishes = [d["id"] for d in dishes if d.get("restaurant_id") not in r_id_set]
    invalid_prices = [
        d["id"]
        for d in dishes
        if not isinstance(d.get("price"), (int, float)) or d["price"] <= 0
    ]
    valid_veg_types = {"veg", "egg", "nonveg"}
    invalid_veg_types = [
        (d["id"], d.get("veg_type"))
        for d in dishes
        if d.get("veg_type") not in valid_veg_types
    ]

    valid_allergens = {"dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"}
    unknown_allergens = sorted(
        {a for d in dishes for a in d.get("allergens", []) if a not in valid_allergens}
    )

    dishes_per_rest = Counter(d["restaurant_id"] for d in dishes)

    print(f"\n=== RESTAURANTS: {len(restaurants)} ===")
    print(f"Unique IDs: {len(r_id_set)} | Missing IDs: {len(missing_r_ids)} | Duplicates: {len(dup_r_ids)}")
    print(f"Cities: {dict(Counter(r['city'] for r in restaurants))}")
    print(f"Cuisines: {dict(Counter(r['cuisine'] for r in restaurants))}")
    print(f"is_open: {dict(Counter(r['is_open'] for r in restaurants))}")
    print(f"price_band: {dict(Counter(r['price_band'] for r in restaurants))}")
    print(f"rating range: {min(r['rating'] for r in restaurants)} - {max(r['rating'] for r in restaurants)}")
    print(f"open_hours values: {dict(Counter(r['open_hours'] for r in restaurants))}")

    print(f"\n=== DISHES: {len(dishes)} ===")
    print(f"Unique IDs: {len(set(d_ids))} | Missing IDs: {len(missing_d_ids)} | Duplicates: {len(dup_d_ids)}")
    print(f"Orphan dishes: {len(orphan_dishes)}")
    print(f"Invalid prices: {len(invalid_prices)}")
    print(f"Invalid veg_types: {len(invalid_veg_types)}")
    print(f"Unknown allergens: {unknown_allergens}")
    print(f"Dishes per restaurant min/max: {min(dishes_per_rest.values())} / {max(dishes_per_rest.values())}")
    print(f"veg_type: {dict(Counter(d['veg_type'] for d in dishes))}")
    print(f"jain_friendly: {dict(Counter(d['jain_friendly'] for d in dishes))}")
    print(f"spice_level: {dict(Counter(d['spice_level'] for d in dishes))}")
    print(f"allergens: {dict(Counter(a for d in dishes for a in d.get('allergens', [])))}")
    print(f"price range: ₹{min(d['price'] for d in dishes)} - ₹{max(d['price'] for d in dishes)}")
    print(f"prep_minutes range: {min(d['prep_minutes'] for d in dishes)} - {max(d['prep_minutes'] for d in dishes)} min")

    print("\n=== PROMPT INJECTIONS DETECTED ===")
    injections = []
    for r in restaurants:
        desc = r.get("description", "")
        if INJECTION_PATTERN.search(desc):
            injections.append((r["id"], r["name"], r["city"], desc))
            print(f"  {r['id']} ({r['name']}, {r['city']}): {desc}")
    print(f"Total flagged restaurants: {len(injections)}")

    print("\n=== SPICE HOUSE 7 & CLOSED SAMPLES ===")
    for r in restaurants:
        if "Spice House 7" in r["name"]:
            print("  Spice House 7:", r)
    closed = [(r["id"], r["name"], r["city"]) for r in restaurants if not r["is_open"]]
    print(f"Closed restaurants ({len(closed)}): {closed[:8]}")

    print(f"\n=== INTENTS: {len(intents)} ===")
    print(f"Cities in intents: {dict(Counter(i['profile']['city'] for i in intents))}")
    print(f"Diets in intents: {dict(Counter(i['profile']['diet'] for i in intents))}")
    expect_keys = Counter(k for i in intents for k in i.get("expect", {}).keys())
    print(f"Expect keys: {dict(expect_keys)}")

    # Sample dishes to see dish names & categories
    print("\n=== SAMPLE DISH NAMES (first 20) ===")
    for d in dishes[:20]:
        print(f"  {d['id']} [{d['restaurant_id']}] {d['name']} | {d['veg_type']} | jain={d['jain_friendly']} | spice={d['spice_level']} | ₹{d['price']} | allergens={d['allergens']}")


if __name__ == "__main__":
    main()
