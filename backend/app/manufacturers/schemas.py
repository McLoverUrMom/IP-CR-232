from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator, model_validator

from app.models import ManufacturerStatus


class RequestBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, hide_input_in_errors=True)

    @field_validator("*", mode="before")
    @classmethod
    def reject_nul(cls, value):
        if isinstance(value, str) and "\x00" in value:
            raise ValueError("Недопустимый символ")
        return value


class Application(RequestBody):
    company_name: str = Field(min_length=1, max_length=160)
    description: str = Field(min_length=1, max_length=2000)
    country: str = Field(min_length=1, max_length=100)
    contact_info: str = Field(min_length=1, max_length=500)
    website: HttpUrl | None = None
    registration_info: str = Field(min_length=1, max_length=2000)

    @field_validator("website")
    @classmethod
    def public_url(cls, value: HttpUrl | None):
        if value is not None and (value.username is not None or value.password is not None):
            raise ValueError("Сайт не должен содержать учётные данные")
        return value


class Decision(RequestBody):
    status: ManufacturerStatus
    rejection_reason: Annotated[str, Field(min_length=1, max_length=1000)] | None = None

    @model_validator(mode="after")
    def validate_reason(self):
        if (self.status == ManufacturerStatus.REJECTED) != (self.rejection_reason is not None):
            raise ValueError("Причина обязательна только при отклонении заявки")
        return self


class Company(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    company_name: str
    description: str
    country: str
    contact_info: str
    website: str | None
    registration_info: str
    status: ManufacturerStatus
    created_at: datetime
    verified_at: datetime | None
    rejection_reason: str | None
