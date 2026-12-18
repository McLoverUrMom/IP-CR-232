from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Manufacturer, ManufacturerStatus as Status, User, UserRole, UserStatus

from .schemas import Application, Decision


class Conflict(Exception):
    pass


TRANSITIONS = {
    Status.PENDING: {Status.APPROVED, Status.REJECTED},
    Status.APPROVED: {Status.SUSPENDED},
}


def submit(db: Session, user_id: UUID, data: Application) -> Manufacturer:
    company = Manufacturer(user_id=user_id, **data.model_dump(mode="json"))
    db.add(company)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise Conflict("Заявка для этого аккаунта уже существует.") from None
        raise
    return company


def company_for(db: Session, user_id: UUID) -> Manufacturer | None:
    return db.scalar(select(Manufacturer).where(Manufacturer.user_id == user_id))


def applications(db: Session) -> list[Manufacturer]:
    query = select(Manufacturer).order_by(Manufacturer.created_at.desc(), Manufacturer.id.desc())
    return list(db.scalars(query))


def review(db: Session, company_id: UUID, decision: Decision) -> Manufacturer | None:
    row = db.execute(
        select(Manufacturer, User)
        .join(User, User.id == Manufacturer.user_id)
        .where(Manufacturer.id == company_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).one_or_none()
    if row is None:
        return None
    company, owner = row
    if decision.status not in TRANSITIONS.get(company.status, set()):
        raise Conflict("Переход недоступен. Обновите список и проверьте статус заявки.")
    if decision.status == Status.APPROVED:
        if owner.status != UserStatus.ACTIVE or owner.role != UserRole.BUYER:
            raise Conflict("Подтвердить можно только заявку активного покупателя.")
        owner.role = UserRole.MANUFACTURER
        company.verified_at = datetime.now(UTC)
    company.status = decision.status
    company.rejection_reason = decision.rejection_reason
    db.commit()
    return company
