from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import (
    AfterValidator, BaseModel, ConfigDict, EmailStr, Field, SecretStr, StringConstraints,
    model_validator,
)

from app.models import UserRole, UserStatus


def normalize_email(value: str) -> str:
    return value.lower()


Username = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=2, max_length=60, pattern=r"^[^\x00-\x1f\x7f]+$"
    ),
]
Email = Annotated[EmailStr, Field(max_length=254), AfterValidator(normalize_email)]


class Form(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)


class Login(Form):
    email: Email
    password: SecretStr = Field(min_length=1, max_length=128)


class Registration(Login):
    username: Username
    password: SecretStr = Field(min_length=12, max_length=128)
    password_confirm: SecretStr = Field(max_length=128)

    @model_validator(mode="after")
    def check_password(self):
        if not self.password.get_secret_value().strip():
            raise ValueError("Пароль не может состоять только из пробелов.")
        if self.password != self.password_confirm:
            raise ValueError("Пароли не совпадают.")
        return self


class ProfileEdit(Form):
    username: Username


class Profile(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    username: str
    email: str
    role: UserRole
    status: UserStatus
    created_at: datetime
