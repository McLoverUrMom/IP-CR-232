from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException

from app.auth.dependencies import Db, private_response, require_csrf, require_roles
from app.models import User, UserRole

from . import service
from .dependencies import approved_manufacturer
from .schemas import Application, Company, Decision

router = APIRouter(tags=["Производители"], dependencies=[Depends(private_response)])
buyer = require_roles(UserRole.BUYER)
applicant = require_roles(UserRole.BUYER, UserRole.MANUFACTURER)
admin = require_roles(UserRole.ADMIN)


@router.post("/manufacturers/apply", status_code=201, response_model=Company,
             dependencies=[Depends(require_csrf)])
def apply(data: Application, db: Db, user: Annotated[User, Depends(buyer)]):
    try:
        return service.submit(db, user.id, data)
    except service.Conflict as exc:
        raise HTTPException(409, str(exc)) from None


@router.get("/manufacturers/me", response_model=Company)
def my_company(db: Db, user: Annotated[User, Depends(applicant)], cabinet: bool = False):
    if cabinet:
        return approved_manufacturer(db, user)
    company = service.company_for(db, user.id)
    if company is None:
        raise HTTPException(404, "Заявка ещё не подана.")
    return company


@router.get("/admin/manufacturers", response_model=list[Company], dependencies=[Depends(admin)])
def list_applications(db: Db):
    return service.applications(db)


@router.patch("/admin/manufacturers/{id}/status", response_model=Company,
              dependencies=[Depends(require_csrf), Depends(admin)])
def change_status(id: UUID, data: Decision, db: Db):
    try:
        company = service.review(db, id, data)
    except service.Conflict as exc:
        raise HTTPException(409, str(exc)) from None
    if company is None:
        raise HTTPException(404, "Заявка не найдена.")
    return company
