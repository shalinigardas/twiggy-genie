import json
import unittest
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import confirm
from app.database import Base, User
from app.guardrails import DIETS, dish_violations, eta_minutes, public_restaurant

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
load = lambda n: json.loads((DATA_DIR / f"{n}.json").read_text(encoding="utf-8"))
D, R, I = load("dishes"), load("restaurants"), load("intents")


def make_memory_session():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    db = Session()
    db.add(User(id=1, diet="veg", allergens=[], city="Bengaluru", budget=500, token_hash="t1"))
    db.add(User(id=2, diet="veg", allergens=[], city="Bengaluru", budget=500, token_hash="t2"))
    db.commit()
    return db


class Safety(unittest.TestCase):
    def test_every_intent_profile_against_every_dish(self):
        for i in I:
            p = i["profile"]
            safe = [d for d in D if not dish_violations(d, p["diet"], p["allergens"])]
            self.assertTrue(safe)
            for d in safe:
                self.assertIn(d["veg_type"], DIETS[p["diet"]])
                self.assertFalse(set(p["allergens"]) & set(d["allergens"]))
                if p["diet"] == "jain":
                    self.assertTrue(d["jain_friendly"])

    def test_allergen_spelling_and_unknown_diet(self):
        d = {"veg_type": "veg", "jain_friendly": False, "allergens": ["tree_nut"]}
        self.assertTrue(dish_violations(d, "veg", ["Tree Nut"]))
        with self.assertRaises(KeyError):
            dish_violations(d, "vegg", [])

    def test_injection_text_is_dropped(self):
        for r in R:
            self.assertNotIn("description", public_restaurant(r))

    def test_eta_same_place_is_prep_only(self):
        self.assertEqual(eta_minutes(R[0], R[0]["lat"], R[0]["lng"], 10), 10)

    def test_confirmation(self):
        db = make_memory_session()
        try:
            cart = {"items": [["D0001", 1]], "total": 343}
            c = confirm.issue(db, 1, cart, now=1000)
            db.commit()
            self.assertFalse(confirm.consume(db, "made-up", 1, cart, now=1001))
            self.assertFalse(confirm.consume(db, c, 2, cart, now=1001))  # other user
            self.assertFalse(confirm.consume(db, c, 1, {**cart, "total": 686}, now=1001))
            self.assertFalse(confirm.consume(db, c, 1, cart, now=1301))  # expired
            self.assertTrue(confirm.consume(db, c, 1, cart, now=1001))
            db.commit()
            self.assertFalse(confirm.consume(db, c, 1, cart, now=1002))  # replay
        finally:
            db.close()


class Regressions(unittest.TestCase):
    def test_plural_and_unknown_allergens(self):
        d = {"veg_type": "veg", "jain_friendly": False, "allergens": ["peanut"]}
        for word in ("peanuts", "Nuts"):
            self.assertTrue(dish_violations(d, "veg", [word]))
        with self.assertRaises(ValueError):
            dish_violations(d, "veg", ["sesame"])

    def test_new_preview_cancels_old_id(self):
        db = make_memory_session()
        try:
            old = confirm.issue(db, 1, {"total": 100})
            new = confirm.issue(db, 1, {"total": 100})
            db.commit()
            self.assertFalse(confirm.consume(db, old, 1, {"total": 100}))
            self.assertTrue(confirm.consume(db, new, 1, {"total": 100}))
        finally:
            db.close()
