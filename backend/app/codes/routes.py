from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request

from app.auth.dependencies import Db, current_user, private_response, require_csrf, require_roles
from app.manufacturers.dependencies import approved_manufacturer
from app.models import Manufacturer, User, UserRole

from . import service, verification
from .schemas import (
    Check, Exported, ExportRequest, Generation, InstancePage, Issued, Outcome, Revocation, Revoked,
)

router = APIRouter(prefix="/codes", tags=["Экземпляры"], dependencies=[Depends(private_response)])
Owner = Annotated[Manufacturer, Depends(approved_manufacturer)]


def verifier(request: Request, user: Annotated[User, Depends(current_user)]) -> User:
    request.app.state.auth_limiter.check(str(user.id), "/codes/verify", 30)
    return user


@router.post("/verify", response_model=Outcome, dependencies=[Depends(require_csrf)])
def verify(data: Check, db: Db, user: Annotated[User, Depends(verifier)], request: Request):
    return verification.verify(db, user.id, data, request.app.state.risk_thresholds)


@router.post("/generate", response_model=Issued, status_code=201, dependencies=[Depends(require_csrf)])
def generate(data: Generation, db: Db, owner: Owner):
    return service.issue(db, owner.id, data)


@router.post("/export", response_model=Exported, status_code=201, dependencies=[Depends(require_csrf)])
def export(data: ExportRequest, db: Db, owner: Owner):
    return service.issue(db, owner.id, data)


@router.get("", response_model=InstancePage, response_model_exclude_unset=True)
def instances(db: Db, owner: Owner, batch_id: UUID | None = None,
              code_id: UUID | None = None, details: bool = False,
              page: int = Query(1, ge=1, le=1_000_000), page_size: int = Query(20, ge=1, le=100)):
    return service.listing(db, owner.id, batch_id, page, page_size, code_id, details)


admin_router = APIRouter(tags=["Экземпляры"], dependencies=[
    Depends(private_response), Depends(require_roles(UserRole.ADMIN)),
])


@admin_router.get("/admin/codes", response_model=InstancePage)
def admin_instances(db: Db, batch_id: UUID | None = None, code_id: UUID | None = None,
                    page: int = Query(1, ge=1, le=1_000_000), page_size: int = Query(20, ge=1, le=100)):
    return service.listing(db, None, batch_id, page, page_size, code_id, details=True)


@router.patch("/{id}/revoke", response_model=Revoked, dependencies=[Depends(require_csrf)])
def revoke(id: UUID, data: Revocation, db: Db,
           user: Annotated[User, Depends(require_roles(UserRole.ADMIN, UserRole.MANUFACTURER))]):
    company_id = None if user.role == UserRole.ADMIN else approved_manufacturer(db, user).id
    return service.revoke(db, company_id, id, data.reason)
