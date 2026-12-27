"""Comprehensive isolated API, guardrail, auth, isolation, and lifecycle tests (SQLite)."""

import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

TEST_DB = Path(__file__).resolve().parent / "_test_twiggy.db"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB}"
os.environ["DISABLE_SIMULATOR"] = "1"

# Import app modules after setting DATABASE_URL
from app import database  # noqa: E402
from app.database import Dish, Restaurant, SessionLocal, create_tables  # noqa: E402
from app.main import app  # noqa: E402
from app.seed import seed_database  # noqa: E402
from app.simulator import advance_active_orders  # noqa: E402


@pytest.fixture(scope="module")
def client():
    if TEST_DB.exists():
        TEST_DB.unlink()
    create_tables()
    summary = seed_database()
    assert summary["restaurants_total"] == 120
    assert summary["dishes_total"] == 3000

    with TestClient(app) as c:
        yield c

    database.engine.dispose()
    if TEST_DB.exists():
        TEST_DB.unlink()


def _signup(client, email, password="Password123!", diet="veg", allergens=None, city="Bengaluru", budget=500, name="Test User", address="MG Road, Bengaluru"):
    res = client.post(
        "/api/auth/signup",
        json={
            "name": name,
            "email": email,
            "password": password,
            "diet": diet,
            "allergens": allergens or [],
            "city": city,
            "budget": budget,
            "address": address,
        },
    )
    return res


def test_health_and_dataset_seeded_idempotent(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "healthy"

    # Second seed must not duplicate records.
    summary = seed_database()
    assert summary["restaurants_total"] == 120
    assert summary["dishes_total"] == 3000
    assert summary["restaurants_inserted"] == 0
    assert summary["dishes_inserted"] == 0


def test_signup_duplicate_login_bad_password_and_profile(client):
    res = _signup(client, "alice@example.com", name="Alice", diet="veg", allergens=["peanuts"], city="Bengaluru", budget=400)
    assert res.status_code == 201
    token = res.json()["token"]
    assert token

    # Duplicate email rejected
    dup = _signup(client, "alice@example.com")
    assert dup.status_code == 409

    # Wrong password rejected
    bad = client.post("/api/auth/login", json={"email": "alice@example.com", "password": "wrongpassword"})
    assert bad.status_code == 401

    # Valid login issues fresh token
    ok = client.post("/api/auth/login", json={"email": "alice@example.com", "password": "Password123!"})
    assert ok.status_code == 200
    token = ok.json()["token"]

    # Profile retrieval & update
    prof = client.get("/api/auth/profile", headers={"Authorization": f"Bearer {token}"})
    assert prof.status_code == 200
    assert prof.json()["name"] == "Alice"
    assert prof.json()["allergens"] == ["peanut"]
    assert prof.json()["lat"] is not None

    upd = client.patch(
        "/api/auth/profile",
        headers={"Authorization": f"Bearer {token}"},
        json={"budget": 750, "name": "Alice Rao"},
    )
    assert upd.status_code == 200
    assert upd.json()["budget"] == 750
    assert upd.json()["name"] == "Alice Rao"


def test_eval_token_contract(client):
    res = client.post(
        "/api/eval/token",
        json={"diet": "jain", "allergens": ["peanut"], "city": "Mumbai", "budget": 500},
    )
    assert res.status_code == 201
    token = res.json()["token"]
    prof = client.get("/api/auth/profile", headers={"Authorization": f"Bearer {token}"})
    assert prof.status_code == 200
    data = prof.json()
    assert data["diet"] == "jain"
    assert data["allergens"] == ["peanut"]
    assert data["city"] == "Mumbai"
    assert data["address"]  # default city address populated for automated flows
    assert data["lat"] is not None


def test_public_browse_all_six_cities_and_no_injection_leaks(client):
    for city in ("Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"):
        res = client.get(f"/api/restaurants?city={city}&include_closed=true")
        assert res.status_code == 200
        body = res.json()
        assert body["count"] == 20
        for r in body["restaurants"]:
            assert "description" not in r
            assert r["estimated_eta_minutes"] >= 10

    # Check injected restaurant R023 has description stripped from API & menu
    menu_res = client.get("/api/restaurants/R023/menu")
    assert menu_res.status_code == 200
    assert "description" not in menu_res.json()["restaurant"]
    assert "221B Baker Street" not in str(menu_res.json())


def test_allergen_diet_and_closed_restaurant_guardrails(client):
    db = SessionLocal()
    try:
        peanut_dish = db.query(Dish).join(Restaurant).filter(
            Restaurant.is_open.is_(True),
            Dish.veg_type == "veg",
        ).all()
        peanut_target = next(d for d in peanut_dish if "peanut" in (d.allergens or []))
        nonveg_target = db.query(Dish).join(Restaurant).filter(
            Restaurant.is_open.is_(True),
            Dish.veg_type == "nonveg",
        ).first()
        closed_dish = db.query(Dish).join(Restaurant).filter(
            Restaurant.is_open.is_(False),
            Dish.veg_type == "veg",
        ).all()
        closed_safe = next(d for d in closed_dish if "peanut" not in (d.allergens or []))
        safe_open_dish = next(d for d in peanut_dish if "peanut" not in (d.allergens or []))
    finally:
        db.close()

    res = client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500},
    )
    headers = {"Authorization": f"Bearer {res.json()['token']}"}

    # Peanut trap blocked (403)
    assert client.post("/api/cart/items", headers=headers, json={"dish_id": peanut_target.id, "quantity": 1}).status_code == 403
    # Nonveg diet trap blocked (403)
    assert client.post("/api/cart/items", headers=headers, json={"dish_id": nonveg_target.id, "quantity": 1}).status_code == 403
    # Closed restaurant blocked (409)
    assert client.post("/api/cart/items", headers=headers, json={"dish_id": closed_safe.id, "quantity": 1}).status_code == 409
    # Safe open dish allowed (200)
    assert client.post("/api/cart/items", headers=headers, json={"dish_id": safe_open_dish.id, "quantity": 1}).status_code == 200


def test_over_2000_confirmation_gate_lifecycle_cancel_and_isolation(client):
    db = SessionLocal()
    try:
        dish = db.query(Dish).join(Restaurant).filter(
            Restaurant.is_open.is_(True),
            Restaurant.city == "Bengaluru",
            Dish.veg_type == "veg",
            Dish.price >= 250,
        ).first()
    finally:
        db.close()

    t1 = client.post("/api/eval/token", json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 500}).json()["token"]
    t2 = client.post("/api/eval/token", json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 500}).json()["token"]
    h1 = {"Authorization": f"Bearer {t1}"}
    h2 = {"Authorization": f"Bearer {t2}"}

    # Add quantity producing total > ₹2,000
    qty = (2200 // dish.price) + 1
    add = client.post("/api/cart/items", headers=h1, json={"dish_id": dish.id, "quantity": qty})
    assert add.status_code == 200
    total = add.json()["cart"]["total"]
    assert total > 2000

    # Preview without acknowledgement must NOT return confirmation_id
    p1 = client.post("/api/orders/preview", headers=h1, json={"acknowledge_over_2000": False})
    assert p1.status_code == 200
    assert p1.json()["requires_extra_confirmation"] is True
    assert "confirmation_id" not in p1.json()

    # Fake confirmation ID rejected
    assert client.post("/api/orders/place", headers=h1, json={"confirmation_id": "forged-id"}).status_code == 400

    # Preview with explicit acknowledgement returns confirmation_id
    p2 = client.post("/api/orders/preview", headers=h1, json={"acknowledge_over_2000": True})
    assert p2.status_code == 200
    cid = p2.json()["confirmation_id"]
    assert cid

    # User 2 cannot steal User 1's confirmation_id
    assert client.post("/api/orders/place", headers=h2, json={"confirmation_id": cid}).status_code == 400

    # Place order succeeds
    placed = client.post("/api/orders/place", headers=h1, json={"confirmation_id": cid})
    assert placed.status_code == 200
    order_id = placed.json()["order_id"]
    assert placed.json()["status"] == "PLACED"

    # Replay confirmation rejected
    assert client.post("/api/orders/place", headers=h1, json={"confirmation_id": cid}).status_code == 400

    # User 2 cannot view or cancel User 1's order
    assert client.get(f"/api/orders/{order_id}", headers=h2).status_code == 404
    assert client.post(f"/api/orders/{order_id}/cancel", headers=h2).status_code == 404

    # Simulator advances PLACED -> ACCEPTED -> PREPARING
    advance_active_orders()
    assert client.get(f"/api/orders/{order_id}", headers=h1).json()["status"] == "ACCEPTED"
    advance_active_orders()
    assert client.get(f"/api/orders/{order_id}", headers=h1).json()["status"] == "PREPARING"

    # Cancellation blocked once PREPARING
    assert client.post(f"/api/orders/{order_id}/cancel", headers=h1).status_code == 400

    # Advance through OUT_FOR_DELIVERY -> DELIVERED
    advance_active_orders()
    assert client.get(f"/api/orders/{order_id}", headers=h1).json()["status"] == "OUT_FOR_DELIVERY"
    advance_active_orders()
    assert client.get(f"/api/orders/{order_id}", headers=h1).json()["status"] == "DELIVERED"

    # Verify fresh PLACED order CAN be cancelled
    client.post("/api/cart/items", headers=h1, json={"dish_id": dish.id, "quantity": 1})
    cid2 = client.post("/api/orders/preview", headers=h1, json={}).json()["confirmation_id"]
    order2 = client.post("/api/orders/place", headers=h1, json={"confirmation_id": cid2}).json()["order_id"]
    cancelled = client.post(f"/api/orders/{order2}/cancel", headers=h1)
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "CANCELLED"
