from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Product, ProductBatch, ProductCode, ProductStatus

from .schemas import Batch, CreateBatch, EditBatch


def owned(company_id: UUID):
    return select(ProductBatch).join(Product).where(Product.manufacturer_id == company_id)


def with_counts(query):
    generated = (
        select(func.count()).select_from(ProductCode)
        .where(ProductCode.batch_id == ProductBatch.id)
        .correlate(ProductBatch).scalar_subquery()
    )
    return query.add_columns(Product.name, Product.barcode, generated)


def view(batch: ProductBatch, name: str, barcode: str, generated: int) -> Batch:
    return Batch(
        id=batch.id, product_id=batch.product_id, product_name=name, barcode=barcode,
        batch_number=batch.batch_number, quantity=batch.quantity, production_date=batch.production_date,
        expiration_date=batch.expiration_date, created_at=batch.created_at,
        generated_count=generated, remaining_count=batch.quantity - generated,
    )


def listing(db: Session, company_id: UUID, product_id: UUID | None, q: str, page: int, page_size: int):
    query = owned(company_id)
    if product_id:
        query = query.where(ProductBatch.product_id == product_id)
    if q:
        query = query.where(ProductBatch.batch_number.icontains(q, autoescape=True))
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = db.execute(
        with_counts(query).order_by(ProductBatch.created_at.desc(), ProductBatch.id.desc())
        .offset((page - 1) * page_size).limit(page_size)
    )
    options = db.execute(
        select(Product.id, Product.name, Product.barcode, Product.status)
        .where(Product.manufacturer_id == company_id).order_by(Product.name, Product.id)
    ).mappings().all()
    return dict(items=[view(*row) for row in rows], page=page, page_size=page_size,
                total=total, products=options)


def details(db: Session, company_id: UUID, batch_id: UUID) -> Batch:
    row = db.execute(with_counts(owned(company_id).where(ProductBatch.id == batch_id))).one_or_none()
    if row is None:
        raise HTTPException(404, "Партия не найдена.")
    return view(*row)


def validate_dates(production, expiration):
    if expiration and expiration < production:
        raise HTTPException(422, "Срок годности заканчивается раньше даты производства.")


def save(db: Session, company_id: UUID, batch: ProductBatch) -> Batch:
    try:
        db.add(batch)
        db.flush()
        result = details(db, company_id, batch.id)
        db.commit()
        return result
    except IntegrityError as exc:
        db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(409, "У этого товара уже есть партия с таким номером.") from None
        raise


def create(db: Session, company_id: UUID, data: CreateBatch) -> Batch:
    validate_dates(data.production_date, data.expiration_date)
    product = db.scalar(select(Product).where(
        Product.id == data.product_id, Product.manufacturer_id == company_id,
    ).with_for_update(read=True))
    if product is None:
        raise HTTPException(404, "Товар не найден.")
    if product.status != ProductStatus.ACTIVE:
        raise HTTPException(409, "Для архивного товара нельзя создать партию.")
    return save(db, company_id, ProductBatch(**data.model_dump()))


def update(db: Session, company_id: UUID, batch_id: UUID, data: EditBatch) -> Batch:
    batch = db.scalar(owned(company_id).where(ProductBatch.id == batch_id)
                      .with_for_update(of=ProductBatch))
    if batch is None:
        raise HTTPException(404, "Партия не найдена.")
    changes = data.model_dump(exclude_unset=True)
    validate_dates(changes.get("production_date", batch.production_date),
                   changes.get("expiration_date", batch.expiration_date))
    if data.quantity is not None:
        used = db.scalar(select(func.count()).select_from(ProductCode)
                         .where(ProductCode.batch_id == batch.id))
        if data.quantity < used:
            raise HTTPException(409, f"Уже создано кодов — {used}. Укажите не меньше {used} экземпляров.")
    for field, value in changes.items():
        setattr(batch, field, value)
    return save(db, company_id, batch)
