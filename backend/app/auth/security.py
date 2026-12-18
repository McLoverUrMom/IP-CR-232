import os
from datetime import datetime, timedelta
from secrets import token_urlsafe
from uuid import UUID

import jwt
from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError

from app.models import UserSession

JWT_ALGORITHM = "HS256"
SESSION_TTL = timedelta(minutes=30)
COOKIE = "pas_session"
hasher = PasswordHasher(type=Type.ID)
_dummy_hash = hasher.hash(token_urlsafe(32))


def signing_key() -> str:
    key = os.environ.get("JWT_SECRET", "")
    if len(key.encode()) < 32:
        raise RuntimeError("JWT_SECRET must contain at least 32 bytes")
    return key


def matches_password(stored: str | None, password: str) -> bool:
    try:
        return hasher.verify(stored or _dummy_hash, password) and stored is not None
    except (InvalidHashError, VerificationError):
        return False


def encode_token(login: UserSession, now: datetime) -> str:
    return jwt.encode(
        {"sub": str(login.user_id), "jti": str(login.id), "iat": now, "exp": login.expires_at},
        signing_key(),
        algorithm=JWT_ALGORITHM,
    )


def decode_token(token: str) -> tuple[UUID, UUID] | None:
    if not token:
        return None
    try:
        claims = jwt.decode(
            token, signing_key(), algorithms=[JWT_ALGORITHM],
            options={"require": ["sub", "jti", "iat", "exp"]},
        )
        return UUID(claims["sub"]), UUID(claims["jti"])
    except (jwt.InvalidTokenError, ValueError, TypeError, AttributeError, OverflowError):
        return None
