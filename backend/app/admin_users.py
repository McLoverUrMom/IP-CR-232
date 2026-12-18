from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import and_, delete, func, or_, select
from sqlalchemy.exc import IntegrityError

from app.auth.dependencies import Db, private_response, require_csrf, require_roles
from app.auth.schemas import Form, Profile
from app.models import User, UserRole, UserSession, UserStatus

router = APIRouter(
    prefix="/admin/users", tags=["Пользователи"], dependencies=[Depends(private_response)]
)
Admin = Annotated[User, Depends(require_roles(UserRole.ADMIN))]
LAST_ADMIN = "Нельзя заблокировать последнего активного администратора."


class UsersPage(BaseModel):
    items: list[Profile]
    total: int
    page: int
    page_size: int


class StatusChange(Form):
    status: UserStatus


@router.get("", response_model=UsersPage)
def users(
    db: Db,
    admin: Admin,
    role: UserRole | None = None,
    status: UserStatus | None = None,
    page: int = Query(1, ge=1, le=1_000_000),
    page_size: int = Query(20, ge=1, le=100),
):
    filters = []
    if role is not None:
        filters.append(User.role == role)
    if status is not None:
        filters.append(User.status == status)
    total = db.scalar(select(func.count()).select_from(User).where(*filters))
    items = db.scalars(
        select(User).where(*filters).order_by(User.created_at.desc(), User.id.desc())
        .offset((page - 1) * page_size).limit(page_size)
    ).all()
    return UsersPage(items=items, total=total, page=page, page_size=page_size)


@router.patch("/{id}/status", response_model=Profile, dependencies=[Depends(require_csrf)])
def set_status(id: UUID, data: StatusChange, db: Db, admin: Admin):
    active_admin = and_(User.role == UserRole.ADMIN, User.status == UserStatus.ACTIVE)
    locked = db.scalars(
        select(User).where(or_(active_admin, User.id == id))
        .order_by(User.id).with_for_update().execution_options(populate_existing=True)
    ).all()
    active_ids = {
        user.id for user in locked
        if user.role == UserRole.ADMIN and user.status == UserStatus.ACTIVE
    }
    if admin.id not in active_ids:
        raise HTTPException(403, "Недостаточно прав.")
    target = next((user for user in locked if user.id == id), None)
    if target is None:
        raise HTTPException(404, "Пользователь не найден.")
    if data.status == UserStatus.BLOCKED and active_ids == {id}:
        raise HTTPException(409, LAST_ADMIN)

    try:
        target.status = data.status
        if data.status == UserStatus.BLOCKED:
            db.execute(delete(UserSession).where(UserSession.user_id == id))
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if getattr(getattr(exc.orig, "diag", None), "constraint_name", None) == "ck_last_active_admin":
            raise HTTPException(409, LAST_ADMIN) from None
        raise
    return target
