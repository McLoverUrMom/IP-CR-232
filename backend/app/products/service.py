from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.manufacturers.dependencies import approved_manufacturer
from app.models import Manufacturer, ManufacturerStatus, Product, User, UserRole

from . import images
from .schemas import Changes, Item, NewProduct


def item(product: Product | None) -> Item:
    if product is None:
        raise HTTPException(404, "Товар не найден.")
    return Item.model_validate(product)


def catalog(db: Session, q, category, manufacturer_id, status, page, page_size):
    query = select(Product).where(Product.status == status)
    if category:
        query = query.where(Product.category == category)
    if manufacturer_id:
        query = query.where(Product.manufacturer_id == manufacturer_id)
    if q:
        query = query.where(or_(Product.name.icontains(q, autoescape=True), Product.barcode == q))
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    products = db.scalars(
        query.options(joinedload(Product.manufacturer))
        .order_by(Product.created_at.desc(), Product.id.desc())
        .offset((page - 1) * page_size).limit(page_size)
    )
    options = db.execute(
        select(Manufacturer.id, Manufacturer.company_name)
        .where(or_(Manufacturer.status == ManufacturerStatus.APPROVED, Manufacturer.products.any()))
        .order_by(Manufacturer.company_name, Manufacturer.id)
    ).mappings().all()
    return dict(items=[item(p) for p in products], total=total, page=page,
                page_size=page_size, manufacturers=options)


def create(db: Session, user: User, data: NewProduct):
    if user.role == UserRole.ADMIN:
        company = db.get(Manufacturer, data.manufacturer_id) if data.manufacturer_id else None
        if not company or company.status != ManufacturerStatus.APPROVED:
            raise HTTPException(422, "Выберите подтверждённого производителя.")
    else:
        company = approved_manufacturer(db, user)
        if data.manufacturer_id not in (None, company.id):
            raise HTTPException(403, "Нельзя создавать товары другой компании.")
    values = data.model_dump(exclude={"image", "manufacturer_id"})
    product = Product(manufacturer_id=company.id, **values)
    return save(db, product, data.image)


def update(db: Session, user: User, product_id: UUID, data: Changes, keys: set[str]):
    company = None if user.role == UserRole.ADMIN else approved_manufacturer(db, user)
    product = db.get(Product, product_id, with_for_update=True)
    if product is None:
        raise HTTPException(404, "Товар не найден.")
    if company and company.id != product.manufacturer_id:
        raise HTTPException(403, "Нельзя изменять товары другой компании.")
    if not keys or (("amount" in keys) != ("unit" in keys)):
        raise HTTPException(422, "Проверьте поля. Количество и единицу изменяют вместе.")
    for field, value in data.model_dump(include=keys, exclude={"image"}).items():
        if value is None and field not in ("amount", "unit"):
            raise HTTPException(422, "Заполните обязательные поля.")
        setattr(product, field, value)
    return save(db, product, data.image)


def save(db, product, image):
    old = product.image_url
    new = None
    try:
        new = images.store(image) if image else None
        if new:
            product.image_url = new
        db.add(product)
        db.flush()
        result = item(product)
        db.commit()
    except Exception as exc:
        db.rollback()
        if new:
            images.discard(new)
        if isinstance(exc, IntegrityError) and getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(409, "Этот EAN-13 уже есть в каталоге.") from None
        raise
    if old and new:
        images.discard(old)
    return result
