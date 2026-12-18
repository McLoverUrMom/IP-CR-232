from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.batches.service import owned
from app.models import (
    CodeStatus, Manufacturer, ManufacturerStatus, Product, ProductBatch, ProductCode, ProductStatus,
)

from . import exports, identifiers
from .schemas import Exported, ExportRequest, Generation, Issued, Revoked


def listing(db: Session, company_id: UUID | None, batch_id: UUID | None, page: int, page_size: int,
            code_id: UUID | None = None, details: bool = False):
    query = (
        select(ProductCode.id, ProductCode.batch_id, ProductBatch.batch_number,
               Product.name.label("product_name"), Product.barcode, ProductCode.status,
               ProductCode.created_at)
        .select_from(ProductCode).join(ProductBatch).join(Product)
    )
    if company_id is not None:
        query = query.where(Product.manufacturer_id == company_id)
    if details:
        query = query.add_columns(ProductCode.revoked_at, ProductCode.revocation_reason)
    if code_id:
        query = query.where(ProductCode.id == code_id)
    if batch_id:
        query = query.where(ProductCode.batch_id == batch_id)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    items = db.execute(
        query.order_by(ProductCode.created_at.desc(), ProductCode.id.desc())
        .limit(page_size).offset((page - 1) * page_size)
    ).mappings().all()
    return dict(items=items, total=total, page=page, page_size=page_size)


def revoke(db: Session, company_id: UUID | None, code_id: UUID, reason: str) -> Revoked:
    query = select(ProductCode).join(ProductBatch).join(Product).where(ProductCode.id == code_id)
    if company_id is not None:
        query = query.where(Product.manufacturer_id == company_id)
    code = db.scalar(query.with_for_update(of=ProductCode).execution_options(populate_existing=True))
    if code is None:
        raise HTTPException(404, "Экземпляр не найден.")
    if code.status == CodeStatus.REVOKED:
        raise HTTPException(409, "Этот экземпляр уже отозван.")
    code.status = CodeStatus.REVOKED
    code.revocation_reason = reason
    code.revoked_at = db.scalar(select(func.clock_timestamp()))
    result = Revoked.model_validate(code, from_attributes=True)
    db.commit()
    return result


def _insert_unique(db: Session, batch_id: UUID, quantity: int) -> list[str]:
    issued = []
    for _ in range(8):
        candidates = {}
        for _ in range(quantity - len(issued)):
            value = identifiers.generate()
            candidates[identifiers.digest(value)] = value
        statement = (
            insert(ProductCode)
            .values([{"batch_id": batch_id, "code_hash": key} for key in sorted(candidates)])
            .on_conflict_do_nothing(index_elements=[ProductCode.code_hash])
            .returning(ProductCode.code_hash)
        )
        issued.extend(candidates[key] for key in db.scalars(statement))
        if len(issued) == quantity:
            return issued
    raise HTTPException(503, "Не удалось сформировать уникальный набор. Выпуск отменён.")


def issue(db: Session, company_id: UUID, request: Generation) -> Issued:
    try:
        batch = db.scalar(
            owned(company_id).where(ProductBatch.id == request.batch_id)
            .with_for_update(of=ProductBatch).execution_options(populate_existing=True)
        )
        if batch is None:
            raise HTTPException(404, "Партия не найдена.")
        product = db.scalar(
            select(Product).join(Manufacturer)
            .where(Product.id == batch.product_id, Manufacturer.status == ManufacturerStatus.APPROVED)
            .with_for_update(read=True)
        )
        if product is None:
            raise HTTPException(403, "Доступ к операциям производителя закрыт.")
        if product.status != ProductStatus.ACTIVE:
            raise HTTPException(409, "Выпуск кодов для архивного товара закрыт.")
        used = db.scalar(select(func.count()).select_from(ProductCode)
                         .where(ProductCode.batch_id == batch.id))
        available = batch.quantity - used
        if request.quantity > available:
            raise HTTPException(409, f"Недостаточно экземпляров в партии. Доступно — {available}.")
        result = Issued(
            batch_id=batch.id, quantity=request.quantity, remaining_count=available - request.quantity,
            codes=_insert_unique(db, batch.id, request.quantity),
        )
        if isinstance(request, ExportRequest):
            try:
                files = exports.render(result.codes, product.name, product.barcode,
                                       batch.batch_number, request.formats)
                result = Exported(**result.model_dump(), files=files)
            except Exception:
                raise HTTPException(503, "Не удалось создать файлы. Выпуск отменён.") from None
        db.commit()
        return result
    except Exception:
        db.rollback()
        raise
