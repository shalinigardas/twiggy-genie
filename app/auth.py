"""Authentication, secure password hashing, eval tokens, and user profiles."""

import hashlib
import hmac
import secrets
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import User, get_db
from app.guardrails import (
    default_city_address,
    get_city_coordinates,
    normalize_allergens,
)


router = APIRouter(tags=["Authentication"])

security = HTTPBearer(auto_error=False)

PASSWORD_ITERATIONS = 600000


# ---------------- PASSWORD SECURITY ----------------

def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    password_hash = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        PASSWORD_ITERATIONS,
    )
    return (
        f"pbkdf2_sha256${PASSWORD_ITERATIONS}"
        f"${salt.hex()}${password_hash.hex()}"
    )


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algorithm, iterations, salt, expected_hash = stored_hash.split("$")
        if algorithm != "pbkdf2_sha256":
            return False
        actual_hash = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            bytes.fromhex(salt),
            int(iterations),
        )
        return hmac.compare_digest(actual_hash.hex(), expected_hash)
    except (ValueError, TypeError):
        return False


# ---------------- TOKEN SECURITY ----------------

def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def authenticate_token(token: str, db: Session) -> User:
    user = db.query(User).filter(User.token_hash == hash_token(token)).first()
    if user is None:
        raise HTTPException(status_code=401, detail="Invalid authentication token")
    return user


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None:
        raise HTTPException(status_code=401, detail="Authentication required")
    return authenticate_token(credentials.credentials, db)


def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: Session = Depends(get_db),
) -> User | None:
    if credentials is None:
        return None
    return authenticate_token(credentials.credentials, db)


def create_user_token(user: User, db: Session) -> str:
    token = secrets.token_urlsafe(32)
    user.token_hash = hash_token(token)
    db.commit()
    return token


def serialize_profile(user: User) -> dict:
    return {
        "id": user.id,
        "name": user.name or (user.email.split("@")[0].title() if user.email else "Guest"),
        "email": user.email,
        "diet": user.diet,
        "allergens": user.allergens or [],
        "city": user.city,
        "budget": user.budget,
        "address": user.address,
        "lat": user.lat,
        "lng": user.lng,
    }


# ---------------- REQUEST MODELS ----------------

class TokenRequest(BaseModel):
    diet: Literal["veg", "jain", "eggetarian", "nonveg"]
    allergens: list[str] = Field(default_factory=list)
    city: str = Field(min_length=1, max_length=100)
    budget: int = Field(default=500, gt=0, le=100000)
    address: str | None = None
    name: str | None = Field(default=None, max_length=120)


class SignupRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=8, max_length=72)
    diet: Literal["veg", "jain", "eggetarian", "nonveg"] = "veg"
    allergens: list[str] = Field(default_factory=list)
    city: str = Field(min_length=1, max_length=100)
    budget: int = Field(default=500, gt=0, le=100000)
    address: str | None = None


class LoginRequest(BaseModel):
    email: str
    password: str


class TokenResponse(BaseModel):
    token: str


class ProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    diet: Literal["veg", "jain", "eggetarian", "nonveg"] | None = None
    allergens: list[str] | None = None
    city: str | None = Field(default=None, min_length=1, max_length=100)
    budget: int | None = Field(default=None, gt=0, le=100000)
    address: str | None = None


# ---------------- EVALUATOR TOKEN ----------------

@router.post("/api/eval/token", response_model=TokenResponse, status_code=201)
def create_eval_token(
    profile: TokenRequest,
    db: Session = Depends(get_db),
):
    """Create a fresh isolated test user and return its bearer token."""
    try:
        allergens = sorted(normalize_allergens(profile.allergens))
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))

    city = profile.city.strip()
    lat, lng = get_city_coordinates(city)
    token = secrets.token_urlsafe(32)

    user = User(
        name=(profile.name.strip() if profile.name else f"Eval User ({city})"),
        diet=profile.diet,
        allergens=allergens,
        city=city,
        budget=profile.budget,
        address=(profile.address.strip() if profile.address else default_city_address(city)),
        lat=lat,
        lng=lng,
        token_hash=hash_token(token),
    )

    try:
        db.add(user)
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Could not create evaluation user")

    return TokenResponse(token=token)


# ---------------- SIGNUP ----------------

@router.post("/api/auth/signup", response_model=TokenResponse, status_code=201)
def signup(
    data: SignupRequest,
    db: Session = Depends(get_db),
):
    email = data.email.strip().lower()
    if "@" not in email or "." not in email.rsplit("@", 1)[-1]:
        raise HTTPException(status_code=400, detail="Invalid email address")

    existing_user = db.query(User).filter(User.email == email).first()
    if existing_user:
        raise HTTPException(status_code=409, detail="Email already registered")

    try:
        allergens = sorted(normalize_allergens(data.allergens))
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))

    city = data.city.strip()
    lat, lng = get_city_coordinates(city)
    token = secrets.token_urlsafe(32)
    display_name = data.name.strip() if data.name else email.split("@")[0].title()

    user = User(
        name=display_name,
        email=email,
        password_hash=hash_password(data.password),
        token_hash=hash_token(token),
        diet=data.diet,
        allergens=allergens,
        city=city,
        budget=data.budget,
        address=data.address.strip() if data.address else None,
        lat=lat,
        lng=lng,
    )

    try:
        db.add(user)
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Could not create account")

    return TokenResponse(token=token)


# ---------------- LOGIN ----------------

@router.post("/api/auth/login", response_model=TokenResponse)
def login(
    data: LoginRequest,
    db: Session = Depends(get_db),
):
    email = data.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()

    if (
        user is None
        or user.password_hash is None
        or not verify_password(data.password, user.password_hash)
    ):
        raise HTTPException(status_code=401, detail="Incorrect email or password")

    try:
        token = create_user_token(user, db)
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Login failed")

    return TokenResponse(token=token)


# ---------------- LOGOUT ----------------

@router.post("/api/auth/logout")
def logout(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user.token_hash = None
    db.commit()
    return {"message": "Logged out successfully"}


# ---------------- GET PROFILE ----------------

@router.get("/api/auth/profile")
def get_profile(
    user: User = Depends(get_current_user),
):
    return serialize_profile(user)


# ---------------- UPDATE PROFILE ----------------

@router.patch("/api/auth/profile")
def update_profile(
    data: ProfileUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    updates = data.model_dump(exclude_unset=True)

    if "allergens" in updates and updates["allergens"] is not None:
        try:
            updates["allergens"] = sorted(normalize_allergens(updates["allergens"]))
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error))

    if "name" in updates and updates["name"] is not None:
        updates["name"] = updates["name"].strip()

    if "city" in updates and updates["city"] is not None:
        city = updates["city"].strip()
        updates["city"] = city
        lat, lng = get_city_coordinates(city)
        updates["lat"] = lat
        updates["lng"] = lng

    if "address" in updates and updates["address"] is not None:
        updates["address"] = updates["address"].strip() or None

    for field, value in updates.items():
        setattr(user, field, value)

    try:
        db.commit()
        db.refresh(user)
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Could not update profile")

    return {
        "message": "Profile updated successfully",
        **serialize_profile(user),
    }
