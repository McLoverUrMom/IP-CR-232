from datetime import UTC, date, datetime, time
from typing import Annotated, Generic, Literal, TypeVar
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session, aliased

from app.auth.dependencies import Db, current_user, private_response, require_roles
from app.manufacturers.dependencies import approved_manufacturer
from app.models import (
    CodeStatus, InputMethod, Manufacturer, Product, ProductBatch, ProductCode, RiskLevel,
    User, UserRole, VerificationHistory as Event, VerificationResult,
)

router = APIRouter(tags=["История проверок"], dependencies=[Depends(private_response)])


class Period(BaseModel):
    date_from: date | None = Field(None, description="Первый день включительно, UTC")
    date_to: date | None = Field(None, description="Последний день включительно, UTC")
    page: int = Field(1, ge=1, le=1_000_000)
    page_size: int = Field(20, ge=1, le=100)

    @model_validator(mode="after")
    def ordered(self):
        if self.date_from and self.date_to and self.date_from > self.date_to:
            raise ValueError("Проверьте диапазон дат.")
        return self


class Filters(Period):
    result: VerificationResult | None = None


class SuspiciousFilters(Period):
    risk_level: Literal["MEDIUM", "HIGH"] | None = None


class Entry(BaseModel):
    id: UUID
    checked_at: datetime
    result: VerificationResult
    input_method: InputMethod
    risk_level: RiskLevel | None
    risk_reason: str | None
    product_id: UUID | None
    product_name: str | None
    barcode: str | None
    batch_number: str | None
    code_id: UUID | None
    code_status: CodeStatus | None
    verification_count: int


class AdminEntry(Entry):
    user_id: UUID


T = TypeVar("T", bound=Entry)


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


def history(db: Session, filters: Filters | SuspiciousFilters, *, user_id: UUID | None = None,
            company_id: UUID | None = None, admin: bool = False):
    query = (
        select(Event.id, Event.checked_at, Event.result, Event.input_method,
               Event.risk_level, Event.risk_reason, Event.code_id,
               ProductCode.status.label("code_status"), ProductBatch.batch_number,
               Product.id.label("product_id"), Product.name.label("product_name"), Product.barcode)
        .select_from(Event).outerjoin(ProductCode).outerjoin(ProductBatch).outerjoin(Product)
    )
    if admin:
        query = query.add_columns(Event.user_id)
    elif company_id is not None:
        query = query.where(Product.manufacturer_id == company_id)
    elif user_id is not None:
        query = query.where(Event.user_id == user_id)
    else:
        raise ValueError("History scope is required")
    if filters.date_from:
        query = query.where(Event.checked_at >= datetime.combine(filters.date_from, time.min, UTC))
    if filters.date_to:
        query = query.where(Event.checked_at <= datetime.combine(filters.date_to, time.max, UTC))
    if isinstance(filters, SuspiciousFilters):
        query = query.where(Event.result == VerificationResult.SUSPICIOUS)
        if filters.risk_level:
            query = query.where(Event.risk_level == filters.risk_level)
    elif filters.result:
        query = query.where(Event.result == filters.result)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    other = aliased(Event)
    checks = (select(func.count()).select_from(other).where(other.code_id == Event.code_id)
              .correlate(Event).scalar_subquery())
    rows = db.execute(
        query.add_columns(checks.label("verification_count"))
        .order_by(Event.checked_at.desc(), Event.id.desc())
        .limit(filters.page_size).offset((filters.page - 1) * filters.page_size)
    ).mappings().all()
    return dict(items=rows, total=total, page=filters.page, page_size=filters.page_size)


@router.get("/history/me", response_model=Page[Entry])
def personal(db: Db, filters: Annotated[Filters, Query()], user: Annotated[User, Depends(current_user)]):
    return history(db, filters, user_id=user.id)


@router.get("/manufacturer/history", response_model=Page[Entry])
def production(db: Db, filters: Annotated[Filters, Query()],
               owner: Annotated[Manufacturer, Depends(approved_manufacturer)]):
    return history(db, filters, company_id=owner.id)


@router.get("/admin/history", response_model=Page[AdminEntry])
def global_history(db: Db, filters: Annotated[Filters, Query()],
                   admin: Annotated[User, Depends(require_roles(UserRole.ADMIN))]):
    return history(db, filters, admin=True)


@router.get("/manufacturer/suspicious", response_model=Page[Entry])
def production_alerts(db: Db, filters: Annotated[SuspiciousFilters, Query()],
                      owner: Annotated[Manufacturer, Depends(approved_manufacturer)]):
    return history(db, filters, company_id=owner.id)


@router.get("/admin/suspicious", response_model=Page[AdminEntry])
def global_alerts(db: Db, filters: Annotated[SuspiciousFilters, Query()],
                  admin: Annotated[User, Depends(require_roles(UserRole.ADMIN))]):
    return history(db, filters, admin=True)
