from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from fastapi import UploadFile
from pydantic import AfterValidator, AliasPath, BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models import ProductStatus


def ean13(value: str) -> str:
    if len(value) != 13 or not value.isascii() or not value.isdigit():
        raise ValueError("EAN-13")
    if sum(int(d) * (1 if i % 2 == 0 else 3) for i, d in enumerate(value)) % 10:
        raise ValueError("EAN-13")
    return value


Barcode = Annotated[str, AfterValidator(ean13)]
Short = Annotated[str, Field(min_length=1, max_length=160)]
Description = Annotated[str, Field(min_length=1, max_length=4000)]
Category = Literal[
    "Парфюмерия", "Декоративная косметика", "Уход за кожей", "Уход за волосами",
    "Средства личной гигиены", "Прочая косметика",
]
Unit = Literal["мл", "л", "г", "кг"]
Amount = Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=3, allow_inf_nan=False)]


class Fields(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    amount: Amount | None = None
    unit: Unit | None = None

    @field_validator("*", mode="before")
    @classmethod
    def clean(cls, value, info):
        if isinstance(value, str):
            if "\x00" in value:
                raise ValueError("Недопустимый символ")
            if info.field_name != "barcode":
                value = value.strip()
            if not value and info.field_name in ("amount", "unit"):
                return None
        return value

    @model_validator(mode="after")
    def check_pair(self):
        if (self.amount is None) != (self.unit is None):
            raise ValueError("Укажите количество и единицу измерения вместе")
        return self


class NewProduct(Fields):
    name: Short
    brand: Short
    country: Short
    category: Category
    description: Description
    barcode: Barcode
    image: UploadFile
    manufacturer_id: UUID | None = None


class Changes(Fields):
    name: Short | None = None
    brand: Short | None = None
    country: Short | None = None
    category: Category | None = None
    description: Description | None = None
    barcode: Barcode | None = None
    image: UploadFile | None = None
    status: ProductStatus | None = None


class Item(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    manufacturer_id: UUID
    manufacturer_name: str = Field(validation_alias=AliasPath("manufacturer", "company_name"))
    name: str
    brand: str
    country: str
    category: str
    barcode: str
    description: str
    image_url: str
    amount: Decimal | None
    unit: str | None
    status: ProductStatus
    created_at: datetime


class CompanyOption(BaseModel):
    id: UUID
    company_name: str


class Catalog(BaseModel):
    items: list[Item]
    total: int
    page: int
    page_size: int
    manufacturers: list[CompanyOption]
