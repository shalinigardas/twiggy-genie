"""Idempotent, dialect-aware dataset seeder for PostgreSQL and SQLite."""

import json
from pathlib import Path

from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from app.database import Dish, Restaurant, SessionLocal, create_tables, engine


BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"

BATCH_SIZE = 500
VALID_VEG_TYPES = {"veg", "egg", "nonveg"}


def load_json(filename: str):
    file_path = DATA_DIR / filename
    with open(file_path, encoding="utf-8") as file:
        return json.load(file)


def validate_records(restaurants: list[dict], dishes: list[dict]) -> dict:
    r_ids = set()
    dup_r = []
    for r in restaurants:
        rid = r.get("id")
        if not rid or rid in r_ids:
            dup_r.append(rid)
        else:
            r_ids.add(rid)

    d_ids = set()
    dup_d = []
    orphans = []
    invalid_prices = []
    invalid_veg = []

    for d in dishes:
        did = d.get("id")
        if not did or did in d_ids:
            dup_d.append(did)
        else:
            d_ids.add(did)
        if d.get("restaurant_id") not in r_ids:
            orphans.append(did)
        if not isinstance(d.get("price"), (int, float)) or d["price"] <= 0:
            invalid_prices.append(did)
        if d.get("veg_type") not in VALID_VEG_TYPES:
            invalid_veg.append(did)

    report = {
        "restaurants_source": len(restaurants),
        "dishes_source": len(dishes),
        "duplicate_restaurant_ids": len(dup_r),
        "duplicate_dish_ids": len(dup_d),
        "orphan_dishes": len(orphans),
        "invalid_prices": len(invalid_prices),
        "invalid_veg_types": len(invalid_veg),
    }
    if any(
        report[k] > 0
        for k in (
            "duplicate_restaurant_ids",
            "duplicate_dish_ids",
            "orphan_dishes",
            "invalid_prices",
            "invalid_veg_types",
        )
    ):
        raise ValueError(f"Dataset validation failed: {report}")
    return report


def _dialect_insert(model, dialect_name: str):
    if dialect_name == "sqlite":
        return sqlite_insert(model)
    return pg_insert(model)


def insert_in_batches(db, model, records: list[dict]) -> int:
    dialect_name = db.bind.dialect.name
    inserted_count = 0

    for start in range(0, len(records), BATCH_SIZE):
        batch = records[start : start + BATCH_SIZE]
        statement = (
            _dialect_insert(model, dialect_name)
            .values(batch)
            .on_conflict_do_nothing(index_elements=["id"])
        )
        result = db.execute(statement)
        if result.rowcount and result.rowcount > 0:
            inserted_count += result.rowcount

    return inserted_count


def seed_database(db=None) -> dict:
    owns_session = db is None
    if owns_session:
        create_tables()
        db = SessionLocal()

    try:
        restaurants = load_json("restaurants.json")
        dishes = load_json("dishes.json")
        validation = validate_records(restaurants, dishes)

        print(f"Target DB dialect: {db.bind.dialect.name if db.bind else engine.dialect.name}")
        print(f"Source restaurants: {len(restaurants)} | Source dishes: {len(dishes)}")

        restaurant_inserted = insert_in_batches(db, Restaurant, restaurants)
        db.commit()

        dish_inserted = insert_in_batches(db, Dish, dishes)
        db.commit()

        total_restaurants = db.query(Restaurant).count()
        total_dishes = db.query(Dish).count()

        summary = {
            **validation,
            "restaurants_inserted": restaurant_inserted,
            "dishes_inserted": dish_inserted,
            "restaurants_total": total_restaurants,
            "dishes_total": total_dishes,
        }

        print(f"Inserted -> restaurants: {restaurant_inserted}, dishes: {dish_inserted}")
        print(f"Totals   -> restaurants: {total_restaurants}, dishes: {total_dishes}")
        return summary

    except Exception as error:
        db.rollback()
        print("SEEDING FAILED:", error)
        raise
    finally:
        if owns_session:
            db.close()


if __name__ == "__main__":
    seed_database()
