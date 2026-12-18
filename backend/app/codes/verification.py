from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models import (
    Product, ProductBatch, ProductCode, VerificationHistory,
    VerificationResult as Result,
)
from app.products.schemas import Item
from app.risk import Assessment, Counts, Thresholds, assess

from . import identifiers
from .schemas import Check, Outcome


def activity(db: Session, code_id: UUID, user_id: UUID, now: datetime) -> Counts:
    event = VerificationHistory
    day = event.checked_at.between(now - timedelta(days=1), now)
    hour = event.checked_at.between(now - timedelta(hours=1), now)
    others = func.count(event.user_id.distinct()).filter(event.user_id != user_id)
    row = db.execute(select(
        func.count() + 1, others + 1, func.count().filter(day) + 1,
        func.count().filter(hour) + 1, others.filter(day) + 1,
    ).where(event.code_id == code_id)).one()
    return Counts(*row)


def verify(db: Session, user_id: UUID, check: Check, limits: Thresholds | None = None) -> Outcome:
    code = None
    product = None
    count = 0
    checked_at = None
    try:
        digest = identifiers.digest(check.code.get_secret_value())
    except ValueError:
        decision = Assessment(Result.INVALID_FORMAT)
    else:
        code = db.scalar(
            select(ProductCode).where(ProductCode.code_hash == digest)
            .options(joinedload(ProductCode.batch).joinedload(ProductBatch.product)
                     .joinedload(Product.manufacturer))
            .with_for_update(of=ProductCode)
            .execution_options(populate_existing=True)
        )
        if code is None:
            decision = Assessment(Result.NOT_FOUND)
        else:
            checked_at = db.scalar(select(func.clock_timestamp()))
            counts = activity(db, code.id, user_id, checked_at)
            count = counts.total
            decision = assess(code.status, counts, limits or Thresholds.configured())
            product = Item.model_validate(code.batch.product)

    outcome = Outcome(result=decision.result, product=product, code_status=code.status if code else None,
                      verification_count=count, risk_level=decision.level, risk_reason=decision.reason)
    db.add(VerificationHistory(
        user_id=user_id, code_id=code.id if code else None,
        result=decision.result, input_method=check.input_method,
        risk_level=decision.level, risk_reason=decision.reason,
        checked_at=checked_at or func.clock_timestamp(),
    ))
    db.commit()
    return outcome
