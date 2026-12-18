import os
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response

from app.models import User

from . import service
from .dependencies import Db, current_user, private_response, require_csrf
from .limits import limit_auth
from .schemas import Login, Profile, ProfileEdit, Registration
from .security import COOKIE, SESSION_TTL


router = APIRouter(tags=["Аккаунт"], dependencies=[Depends(private_response)])
auth_checks = [Depends(require_csrf), Depends(limit_auth)]
Account = Annotated[User, Depends(current_user)]


@router.post("/auth/register", status_code=201, response_model=Profile, dependencies=auth_checks)
def register(data: Registration, db: Db):
    try:
        return service.create_account(db, data)
    except service.EmailTaken:
        raise HTTPException(409, "Этот адрес электронной почты уже зарегистрирован.") from None


@router.post("/auth/login", response_model=Profile, dependencies=auth_checks)
def login(data: Login, request: Request, response: Response, db: Db):
    try:
        result = service.sign_in(db, data, request.cookies.get(COOKIE, ""))
    except service.BlockedAccount:
        raise HTTPException(403, "Учётная запись заблокирована.") from None
    if result is None:
        raise HTTPException(401, "Неверная почта или пароль.")
    user, token = result
    response.set_cookie(
        COOKIE, token, max_age=int(SESSION_TTL.total_seconds()),
        httponly=True, secure=os.getenv("COOKIE_SECURE", "false").lower() == "true",
        samesite="strict", path="/",
    )
    return user


@router.post("/auth/logout", status_code=204, dependencies=[Depends(require_csrf)])
def logout(request: Request, response: Response, db: Db):
    service.revoke_session(db, request.cookies.get(COOKIE, ""))
    db.commit()
    response.delete_cookie(
        COOKIE, path="/", httponly=True, samesite="strict",
        secure=os.getenv("COOKIE_SECURE", "false").lower() == "true",
    )


@router.get("/auth/me", response_model=Profile)
def profile(user: Account):
    return user


@router.patch("/users/me", response_model=Profile, dependencies=[Depends(require_csrf)])
def edit_profile(data: ProfileEdit, user: Account, db: Db):
    user.username = data.username
    db.commit()
    return user
