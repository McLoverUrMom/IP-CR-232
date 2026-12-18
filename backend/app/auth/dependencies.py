from datetime import UTC, datetime
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.config import cors_origins
from app.models import User, UserRole, UserSession, UserStatus

from .security import COOKIE, decode_token


def get_session(request: Request):
    with Session(request.app.state.engine, expire_on_commit=False) as session:
        yield session


Db = Annotated[Session, Depends(get_session)]


def private_response(response: Response):
    response.headers["Cache-Control"] = "no-store"


def require_csrf(
    request: Request,
    x_pas_request: Annotated[str | None, Header(description="Укажите 1 для изменения данных.")] = None,
) -> None:
    origin = request.headers.get("origin")
    allowed = {*cors_origins(), "http://localhost:8000", "http://127.0.0.1:8000"}
    if x_pas_request != "1" or (origin is not None and origin not in allowed):
        raise HTTPException(403, "Запрос отклонён. Обновите страницу и повторите попытку.")


def current_session(request: Request, db: Db) -> UserSession:
    ids = decode_token(request.cookies.get(COOKIE, ""))
    if ids:
        user_id, login_id = ids
        login = db.scalar(
            select(UserSession).options(joinedload(UserSession.user)).where(
                UserSession.id == login_id, UserSession.user_id == user_id,
                UserSession.expires_at > datetime.now(UTC),
            )
        )
        if login:
            if login.user.status != UserStatus.ACTIVE:
                raise HTTPException(403, "Учётная запись заблокирована.")
            return login
    raise HTTPException(401, "Войдите в аккаунт, чтобы продолжить.")


def current_user(login: Annotated[UserSession, Depends(current_session)]) -> User:
    return login.user


def require_roles(*roles: UserRole):
    def authorize(user: Annotated[User, Depends(current_user)]) -> User:
        if user.role not in roles:
            raise HTTPException(403, "Недостаточно прав.")
        return user

    return authorize
