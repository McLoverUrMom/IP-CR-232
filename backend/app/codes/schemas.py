from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator

from app.models import CodeStatus, InputMethod, RiskLevel, VerificationResult
from app.products.schemas import Item

from .identifiers import contains_identifier


class Check(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    code: SecretStr = Field(max_length=256, repr=False)
    input_method: InputMethod


class Outcome(BaseModel):
    result: VerificationResult
    risk_level: RiskLevel | None
    risk_reason: str | None
    code_status: CodeStatus | None
    verification_count: int
    product: Item | None


class Generation(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    batch_id: UUID
    quantity: int = Field(strict=True, ge=1, le=1000)


class Issued(BaseModel):
    batch_id: UUID
    quantity: int
    remaining_count: int
    codes: list[str] = Field(repr=False)


class ExportRequest(Generation):
    formats: list[Literal["CSV", "PNG", "PDF"]] = Field(min_length=1, max_length=3)

    @field_validator("formats")
    @classmethod
    def unique_formats(cls, values):
        if len(set(values)) != len(values):
            raise ValueError("Повтор формата")
        return values


class ExportFile(BaseModel):
    filename: str
    media_type: str
    content_base64: str = Field(repr=False)


class Exported(Issued):
    files: list[ExportFile] = Field(repr=False)


class Revocation(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, hide_input_in_errors=True)

    reason: str = Field(min_length=1, max_length=1000, repr=False)

    @field_validator("reason")
    @classmethod
    def safe_reason(cls, value: str) -> str:
        if "\x00" in value or contains_identifier(value):
            raise ValueError("Укажите причину без PAS-ID.")
        return value


class Revoked(BaseModel):
    id: UUID
    status: CodeStatus
    revoked_at: datetime
    revocation_reason: str


class Instance(BaseModel):
    id: UUID
    batch_id: UUID
    batch_number: str
    product_name: str
    barcode: str
    status: CodeStatus
    created_at: datetime
    revoked_at: datetime | None = None
    revocation_reason: str | None = None


class InstancePage(BaseModel):
    items: list[Instance]
    total: int
    page: int
    page_size: int
