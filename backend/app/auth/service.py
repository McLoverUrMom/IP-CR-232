from datetime import UTC, datetime

from sqlalchemy import delete, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import User, UserRole, UserSession, UserStatus

from .schemas import Login, Registration
from .security import SESSION_TTL, decode_token, encode_token, hasher, matches_password


class EmailTaken(Exception):
    pass


class AdminExists(Exception):
    pass


class BlockedAccount(Exception):
    pass


def create_account(db: Session, data: Registration, *, first_admin: bool = False) -> User:
    if first_admin:
        db.execute(text("SELECT pg_advisory_xact_lock(81273001)"))
        if db.scalar(select(User.id).where(User.role == UserRole.ADMIN).limit(1)):
            raise AdminExists

    user = User(
        username=data.username,
        email=data.email,
        password_hash=hasher.hash(data.password.get_secret_value()),
        role=UserRole.ADMIN if first_admin else UserRole.BUYER,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise EmailTaken from None
        raise
    return user


def revoke_session(db: Session, token: str) -> None:
    ids = decode_token(token)
    if ids:
        user_id, login_id = ids
        db.execute(delete(UserSession).where(
            UserSession.id == login_id, UserSession.user_id == user_id,
        ))


def sign_in(db: Session, data: Login, previous_token: str) -> tuple[User, str] | None:
    user = db.scalar(select(User).where(User.email == data.email))
    valid = matches_password(user.password_hash if user else None, data.password.get_secret_value())
    if user is None or not valid:
        return None
    db.refresh(user, with_for_update=True)
    if user.status != UserStatus.ACTIVE:
        raise BlockedAccount

    now = datetime.now(UTC)
    db.execute(delete(UserSession).where(UserSession.expires_at <= now))
    revoke_session(db, previous_token)
    login = UserSession(user_id=user.id, expires_at=now + SESSION_TTL)
    db.add(login)
    db.flush()
    token = encode_token(login, now)
    db.commit()
    return user, token
