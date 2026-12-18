from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Form, HTTPException, Query, Request
from fastapi.responses import FileResponse
from sqlalchemy import select

from app.auth.dependencies import Db, private_response, require_csrf, require_roles
from app.models import Product, ProductStatus, User, UserRole

from . import images, service
from .schemas import Barcode, Catalog, Category, Changes, Item, NewProduct

router = APIRouter(prefix="/products", tags=["Каталог"])
Editor = Annotated[User, Depends(require_roles(UserRole.ADMIN, UserRole.MANUFACTURER))]
writes = [Depends(require_csrf), Depends(private_response)]


@router.get("", response_model=Catalog)
def catalog(db: Db, q: str = Query("", max_length=160, pattern=r"^[^\x00]*$"),
            category: Category | None = None, manufacturer_id: UUID | None = None,
            status: ProductStatus = ProductStatus.ACTIVE,
            page: int = Query(1, ge=1, le=1000000), page_size: int = Query(12, ge=1, le=48)):
    return service.catalog(db, q.strip(), category, manufacturer_id, status, page, page_size)


@router.get("/barcode/{barcode}", response_model=Item)
def by_barcode(barcode: Barcode, db: Db):
    return service.item(db.scalar(select(Product).where(Product.barcode == barcode)))


@router.get("/photos/{key}.jpg", response_class=FileResponse)
def photo(key: UUID):
    path = images.ROOT / f"{key}.jpg"
    if not path.is_file():
        raise HTTPException(404, "Фотография не найдена.")
    return FileResponse(path, media_type="image/jpeg", headers={"X-Content-Type-Options": "nosniff"})


@router.get("/{id}", response_model=Item)
def details(id: UUID, db: Db):
    return service.item(db.get(Product, id))


@router.post("", status_code=201, response_model=Item, dependencies=writes)
def create(db: Db, user: Editor, data: Annotated[NewProduct, Form(media_type="multipart/form-data")]):
    return service.create(db, user, data)


async def submitted_keys(request: Request) -> set[str]:
    return set(await request.form())


@router.patch("/{id}", response_model=Item, dependencies=writes)
def update(id: UUID, db: Db, user: Editor, data: Annotated[Changes, Form(media_type="multipart/form-data")],
           keys: Annotated[set[str], Depends(submitted_keys)]):
    return service.update(db, user, id, data, keys)
