import re
from datetime import date, datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models import ProductStatus


Number = Annotated[str, Field(min_length=1, max_length=100, pattern=r"^[^\x00-\x1f\x7f]+$")]
Quantity = Annotated[int, Field(strict=True, ge=1, le=2_147_483_647)]


class BatchInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, hide_input_in_errors=True)

    expiration_date: date | None = None

    @field_validator("production_date", "expiration_date", mode="before", check_fields=False)
    @classmethod
    def calendar_date(cls, value):
        if value is not None and (
            not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value)
        ):
            raise ValueError("Expected YYYY-MM-DD")
        return value


class CreateBatch(BatchInput):
    product_id: UUID
    batch_number: Number
    quantity: Quantity
    production_date: date


class EditBatch(BatchInput):
    batch_number: Number | None = None
    quantity: Quantity | None = None
    production_date: date | None = None

    @model_validator(mode="after")
    def check_changes(self):
        if not self.model_fields_set or any(
            getattr(self, key) is None for key in self.model_fields_set - {"expiration_date"}
        ):
            raise ValueError("Only expiration_date may be cleared")
        return self


class Batch(BaseModel):
    id: UUID
    product_id: UUID
    product_name: str
    barcode: str
    batch_number: str
    quantity: int
    production_date: date
    expiration_date: date | None
    created_at: datetime
    generated_count: int
    remaining_count: int


class ProductOption(BaseModel):
    id: UUID
    name: str
    barcode: str
    status: ProductStatus


class BatchPage(BaseModel):
    items: list[Batch]
    total: int
    page: int
    page_size: int
    products: list[ProductOption]
