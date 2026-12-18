from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import Date, func, select
from sqlalchemy.orm import Session

from app.auth.dependencies import Db, private_response, require_roles
from app.manufacturers.dependencies import approved_manufacturer
from app.models import (
    CodeStatus, Manufacturer, ManufacturerStatus, Product, ProductBatch, ProductCode,
    RiskLevel, User, UserRole, VerificationHistory as Event, VerificationResult as Result,
)

router = APIRouter(tags=["Статистика"], dependencies=[Depends(private_response)])


class Day(BaseModel):
    date: date
    checks: int


class Statistics(BaseModel):
    date_from: date
    date_to: date
    products: int
    batches: int
    generated_codes: int
    revoked_codes: int
    checked_codes: int
    checks: int
    repeated: int
    suspicious: int
    results: dict[Result, int]
    risks: dict[RiskLevel, int]
    daily: list[Day]


class GlobalStatistics(Statistics):
    users: int
    manufacturers: int
    pending_applications: int


def period(date_from: date | None = None, date_to: date | None = None) -> tuple[date, date]:
    end = date_to or datetime.now(UTC).date()
    start = date_from or date.fromordinal(max(1, end.toordinal() - 29))
    if not 0 <= (end - start).days < 3660:
        raise HTTPException(422, "Выберите период от 1 до 3660 дней включительно.")
    return start, end


def inventory(company_id: UUID | None):
    products = select(Product.id)
    batches = select(ProductBatch.id)
    codes = select(ProductCode.status)
    if company_id is not None:
        products = products.where(Product.manufacturer_id == company_id)
        batches = batches.where(ProductBatch.product_id.in_(products))
        codes = codes.where(ProductCode.batch_id.in_(batches))
    registry = codes.subquery()
    fields = {
        "products": select(func.count()).select_from(products.subquery()),
        "batches": select(func.count()).select_from(batches.subquery()),
        "generated_codes": select(func.count()).select_from(registry),
        "revoked_codes": select(func.count()).select_from(registry).where(registry.c.status == CodeStatus.REVOKED),
    }
    if company_id is None:
        fields.update(
            users=select(func.count()).select_from(User),
            manufacturers=select(func.count()).select_from(Manufacturer).where(
                Manufacturer.status.in_([ManufacturerStatus.APPROVED, ManufacturerStatus.SUSPENDED])),
            pending_applications=select(func.count()).select_from(Manufacturer).where(
                Manufacturer.status == ManufacturerStatus.PENDING),
        )
    return [query.scalar_subquery().label(key) for key, query in fields.items()]


def statistics(db: Session, dates: tuple[date, date], company_id: UUID | None):
    start, end = dates
    query = select(
        Event.code_id, Event.result, Event.risk_level,
        func.timezone("UTC", Event.checked_at).cast(Date).label("day"),
    ).where(Event.checked_at.between(datetime.combine(start, time.min, UTC),
                                    datetime.combine(end, time.max, UTC)))
    if company_id is not None:
        query = (query.join(ProductCode).join(ProductBatch).join(Product)
                 .where(Product.manufacturer_id == company_id))
    events = query.cte("events")
    daily = (select(events.c.day, func.count().label("checks"))
             .group_by(events.c.day).subquery())
    by_day = select(func.jsonb_object_agg(daily.c.day, daily.c.checks)).scalar_subquery()
    summary = select(
        *inventory(company_id), by_day.label("by_day"),
        func.count().label("checks"), func.count(events.c.code_id.distinct()).label("checked_codes"),
        *(func.count().filter(events.c.result == result).label(result.value) for result in Result),
        *(func.count().filter(events.c.risk_level == risk).label(risk.value) for risk in RiskLevel),
    ).select_from(events)
    data = dict(db.execute(summary).mappings().one())
    counts = data.pop("by_day") or {}
    results = {key: data.pop(key.value) for key in Result}
    risks = {key: data.pop(key.value) for key in RiskLevel}
    days = (start + timedelta(days=i) for i in range((end - start).days + 1))
    return dict(**data, date_from=start, date_to=end, results=results, risks=risks,
                repeated=results[Result.REPEATED], suspicious=results[Result.SUSPICIOUS],
                daily=[Day(date=day, checks=counts.get(day.isoformat(), 0)) for day in days])


Period = Annotated[tuple[date, date], Depends(period)]


@router.get("/manufacturer/statistics", response_model=Statistics)
def manufacturer_statistics(db: Db, dates: Period, owner: Annotated[Manufacturer, Depends(approved_manufacturer)]):
    return statistics(db, dates, owner.id)


@router.get("/admin/statistics", response_model=GlobalStatistics,
            dependencies=[Depends(require_roles(UserRole.ADMIN))])
def admin_statistics(db: Db, dates: Period):
    return statistics(db, dates, None)
