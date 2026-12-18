from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Annotated
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import BYTEA
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

from .enums import (
    CodeStatus,
    InputMethod,
    ManufacturerStatus,
    ProductStatus,
    RiskLevel,
    UserRole,
    UserStatus,
    VerificationResult,
)

PrimaryKey = Annotated[
    UUID, mapped_column(primary_key=True, server_default=sa.text("gen_random_uuid()"))
]
Timestamp = Annotated[
    datetime, mapped_column(sa.DateTime(timezone=True), server_default=sa.func.now())
]


def enum_type(cls: type[StrEnum]) -> sa.Enum:
    return sa.Enum(cls, native_enum=False, create_constraint=True)


class User(Base):
    __tablename__ = "users"

    id: Mapped[PrimaryKey]
    username: Mapped[str]
    email: Mapped[str] = mapped_column(unique=True)
    password_hash: Mapped[str] = mapped_column(sa.Text)
    role: Mapped[UserRole] = mapped_column(enum_type(UserRole), server_default="BUYER")
    status: Mapped[UserStatus] = mapped_column(enum_type(UserStatus), server_default="ACTIVE")
    created_at: Mapped[Timestamp]

    manufacturer: Mapped[Manufacturer | None] = relationship(
        back_populates="user", passive_deletes="all"
    )
    verifications: Mapped[list[VerificationHistory]] = relationship(
        back_populates="user", passive_deletes="all"
    )


class UserSession(Base):
    __tablename__ = "user_sessions"

    id: Mapped[PrimaryKey]
    user_id: Mapped[UUID] = mapped_column(
        sa.ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    expires_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), index=True)
    user: Mapped[User] = relationship()


class Manufacturer(Base):
    __tablename__ = "manufacturers"
    __table_args__ = (
        sa.CheckConstraint(
            "(status = 'REJECTED' AND rejection_reason IS NOT NULL "
            r"AND rejection_reason ~ '\S' AND char_length(rejection_reason) <= 1000) OR "
            "(status <> 'REJECTED' AND rejection_reason IS NULL)",
            name="ck_manufacturers_rejection_reason",
        ),
    )

    id: Mapped[PrimaryKey]
    user_id: Mapped[UUID] = mapped_column(
        sa.ForeignKey("users.id", ondelete="RESTRICT"), unique=True
    )
    company_name: Mapped[str]
    description: Mapped[str] = mapped_column(sa.Text)
    country: Mapped[str]
    website: Mapped[str | None]
    contact_info: Mapped[str] = mapped_column(sa.Text)
    registration_info: Mapped[str] = mapped_column(sa.Text)
    status: Mapped[ManufacturerStatus] = mapped_column(
        enum_type(ManufacturerStatus), server_default="PENDING"
    )
    created_at: Mapped[Timestamp]
    verified_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    rejection_reason: Mapped[str | None] = mapped_column(sa.Text)

    user: Mapped[User] = relationship(back_populates="manufacturer")
    products: Mapped[list[Product]] = relationship(
        back_populates="manufacturer", passive_deletes="all"
    )


class Product(Base):
    __tablename__ = "products"
    __table_args__ = (
        sa.CheckConstraint("barcode ~ '^[0-9]{13}$'", name="ck_products_barcode"),
        sa.CheckConstraint(
            "(amount IS NULL AND unit IS NULL) OR "
            "(amount IS NOT NULL AND amount > 0 AND amount < 'Infinity'::numeric "
            r"AND unit IS NOT NULL AND unit ~ '\S')",
            name="ck_products_amount_unit",
        ),
    )

    id: Mapped[PrimaryKey]
    manufacturer_id: Mapped[UUID] = mapped_column(
        sa.ForeignKey("manufacturers.id", ondelete="RESTRICT"), index=True
    )
    name: Mapped[str]
    brand: Mapped[str]
    category: Mapped[str]
    barcode: Mapped[str] = mapped_column(sa.String(13), unique=True)
    description: Mapped[str] = mapped_column(sa.Text)
    image_url: Mapped[str] = mapped_column(sa.Text)
    amount: Mapped[Decimal | None]
    unit: Mapped[str | None]
    country: Mapped[str]
    status: Mapped[ProductStatus] = mapped_column(
        enum_type(ProductStatus), server_default="ACTIVE"
    )
    created_at: Mapped[Timestamp]

    manufacturer: Mapped[Manufacturer] = relationship(back_populates="products")
    batches: Mapped[list[ProductBatch]] = relationship(
        back_populates="product", passive_deletes="all"
    )


class ProductBatch(Base):
    __tablename__ = "product_batches"
    __table_args__ = (
        sa.UniqueConstraint("product_id", "batch_number", name="uq_batches_product_number"),
        sa.CheckConstraint("quantity > 0", name="ck_batches_quantity"),
        sa.CheckConstraint("expiration_date >= production_date", name="ck_batches_dates"),
    )

    id: Mapped[PrimaryKey]
    product_id: Mapped[UUID] = mapped_column(sa.ForeignKey("products.id", ondelete="RESTRICT"))
    batch_number: Mapped[str]
    quantity: Mapped[int]
    production_date: Mapped[date]
    expiration_date: Mapped[date | None]
    created_at: Mapped[Timestamp]

    product: Mapped[Product] = relationship(back_populates="batches")
    codes: Mapped[list[ProductCode]] = relationship(
        back_populates="batch", passive_deletes="all"
    )


class ProductCode(Base):
    __tablename__ = "product_codes"
    __table_args__ = (
        sa.CheckConstraint("octet_length(code_hash) = 32", name="ck_codes_sha256"),
        sa.CheckConstraint(
            "(status = 'ACTIVE' AND revoked_at IS NULL AND revocation_reason IS NULL) OR "
            "(status = 'REVOKED' AND revoked_at IS NOT NULL "
            r"AND revocation_reason IS NOT NULL AND revocation_reason ~ '\S')",
            name="ck_codes_revocation",
        ),
    )

    id: Mapped[PrimaryKey]
    batch_id: Mapped[UUID] = mapped_column(
        sa.ForeignKey("product_batches.id", ondelete="RESTRICT"), index=True
    )
    code_hash: Mapped[bytes] = mapped_column(BYTEA, unique=True)
    status: Mapped[CodeStatus] = mapped_column(enum_type(CodeStatus), server_default="ACTIVE")
    created_at: Mapped[Timestamp]
    revoked_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    revocation_reason: Mapped[str | None] = mapped_column(sa.Text)

    batch: Mapped[ProductBatch] = relationship(back_populates="codes")
    verifications: Mapped[list[VerificationHistory]] = relationship(
        back_populates="code", passive_deletes="all"
    )


class VerificationHistory(Base):
    __tablename__ = "verification_history"
    __table_args__ = (
        sa.CheckConstraint(
            "(code_id IS NULL) = (result IN ('NOT_FOUND', 'INVALID_FORMAT'))",
            name="ck_history_code",
        ),
        sa.CheckConstraint(
            "(result IN ('NOT_FOUND', 'INVALID_FORMAT', 'REVOKED') AND risk_level IS NULL) OR "
            "(result IN ('VALID', 'REPEATED') AND risk_level IS NOT NULL AND risk_level = 'LOW') OR "
            "(result = 'SUSPICIOUS' AND risk_level IS NOT NULL AND risk_level IN ('MEDIUM', 'HIGH') "
            r"AND risk_reason IS NOT NULL AND risk_reason ~ '\S')",
            name="ck_history_risk",
        ),
        sa.Index("ix_history_user_time", "user_id", "checked_at"),
        sa.Index("ix_history_code_time", "code_id", "checked_at"),
        sa.Index("ix_history_result_time", "result", "checked_at"),
        sa.Index("ix_history_risk_time", "risk_level", "checked_at", "id"),
        sa.Index("ix_history_time", "checked_at"),
    )

    id: Mapped[PrimaryKey]
    user_id: Mapped[UUID] = mapped_column(sa.ForeignKey("users.id", ondelete="RESTRICT"))
    code_id: Mapped[UUID | None] = mapped_column(
        sa.ForeignKey("product_codes.id", ondelete="RESTRICT")
    )
    result: Mapped[VerificationResult] = mapped_column(enum_type(VerificationResult))
    input_method: Mapped[InputMethod] = mapped_column(enum_type(InputMethod))
    risk_level: Mapped[RiskLevel | None] = mapped_column(enum_type(RiskLevel))
    risk_reason: Mapped[str | None] = mapped_column(sa.Text)
    checked_at: Mapped[Timestamp]

    user: Mapped[User] = relationship(back_populates="verifications")
    code: Mapped[ProductCode | None] = relationship(back_populates="verifications")
