from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import DeclarativeBase

from app.config import database_url


class Base(DeclarativeBase):
    pass


def build_engine() -> Engine:
    return create_engine(
        database_url(),
        pool_pre_ping=True,
        pool_timeout=3,
        hide_parameters=True,
        connect_args={"connect_timeout": 3},
    )


def check_database(engine: Engine) -> bool:
    with engine.connect() as connection:
        return connection.scalar(text("SELECT 1")) == 1
