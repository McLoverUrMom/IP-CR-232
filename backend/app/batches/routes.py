from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.auth.dependencies import Db, private_response, require_csrf
from app.manufacturers.dependencies import approved_manufacturer
from app.models import Manufacturer

from . import service
from .schemas import Batch, BatchPage, CreateBatch, EditBatch

router = APIRouter(prefix="/batches", tags=["Производственные партии"],
                   dependencies=[Depends(private_response)])
Owner = Annotated[Manufacturer, Depends(approved_manufacturer)]


@router.get("", response_model=BatchPage)
def batches(db: Db, owner: Owner, product_id: UUID | None = None,
            q: str = Query("", max_length=100, pattern=r"^[^\x00]*$"),
            page: int = Query(1, ge=1, le=1_000_000), page_size: int = Query(12, ge=1, le=48)):
    return service.listing(db, owner.id, product_id, q.strip(), page, page_size)


@router.get("/{id}", response_model=Batch)
def details(id: UUID, db: Db, owner: Owner):
    return service.details(db, owner.id, id)


@router.post("", response_model=Batch, status_code=201, dependencies=[Depends(require_csrf)])
def create(data: CreateBatch, db: Db, owner: Owner):
    return service.create(db, owner.id, data)


@router.patch("/{id}", response_model=Batch, dependencies=[Depends(require_csrf)])
def update(id: UUID, data: EditBatch, db: Db, owner: Owner):
    return service.update(db, owner.id, id, data)
