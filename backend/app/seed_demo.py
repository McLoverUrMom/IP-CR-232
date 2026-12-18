import os
from contextlib import ExitStack
from datetime import UTC, datetime, timedelta
from io import BytesIO
from uuid import NAMESPACE_URL, uuid5

from fastapi import UploadFile
from PIL import Image, ImageDraw, ImageFont
from sqlalchemy import Connection, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.auth.security import hasher
from app.codes import identifiers, service, verification
from app.codes.schemas import Check, Generation
from app.config import database_url
from app.database import build_engine
from app.models import Manufacturer, Product, ProductBatch, ProductCode, User, UserRole
from app.products import images
from app.risk import Thresholds

DATABASES = {"pas_demo", "pas_test"}
ACCOUNTS = {
    "admin": ("Демо Администратор", UserRole.ADMIN),
    "buyer1": ("Покупатель 1", UserRole.BUYER),
    "buyer2": ("Покупатель 2", UserRole.BUYER),
    "maker1": ("Мастерская ароматов", UserRole.MANUFACTURER),
    "maker2": ("Студия ухода", UserRole.MANUFACTURER),
}


class DemoError(Exception):
    pass


def _illustration(perfume: bool) -> str:
    image = Image.new("RGB", (600, 600), "#ffffff")
    draw = ImageDraw.Draw(image)
    ink, tint = ("#593b37", "#f2c5a6") if perfume else ("#164b54", "#a0dcd2")
    draw.ellipse((110, 480, 490, 523), fill="#edf0f4")
    if perfume:
        draw.rounded_rectangle((238, 77, 362, 178), radius=12, fill=ink)
        draw.rectangle((255, 165, 345, 205), fill="#c79a58")
        draw.rounded_rectangle((135, 194, 465, 495), radius=36, fill=tint, outline=ink, width=4)
        draw.rounded_rectangle((149, 209, 451, 480), radius=28, outline="#fff3e6", width=6)
    else:
        draw.rounded_rectangle((103, 213, 497, 497), radius=50, fill=tint, outline=ink, width=4)
        draw.rounded_rectangle((99, 165, 501, 263), radius=20, fill=ink)
        draw.line((115, 248, 485, 248), fill="#589c96", width=4)
    draw.rectangle((174, 286, 426, 429), fill="#fffdf7")
    draw.text((300, 330), "VELA" if perfume else "NIVA", fill=ink,
              font=ImageFont.load_default(size=42), anchor="mm")
    draw.text((300, 389), "PARFUM   50 ml" if perfume else "CREAM   80 g", fill=ink,
              font=ImageFont.load_default(size=20), anchor="mm")
    content = BytesIO()
    image.save(content, format="PNG")
    content.seek(0)
    return images.store(UploadFile(file=content, filename="demo.png"))


def _examples(db: Session, batch: ProductBatch, users: dict[str, User]) -> None:
    company_id = batch.product.manufacturer_id
    request = Generation(batch_id=batch.id, quantity=5)
    _, valid, repeated, suspicious, revoked = service.issue(db, company_id, request).codes

    def check(code: str, buyer: str = "buyer1", method: str = "MANUAL") -> None:
        data = Check(code=code, input_method=method)
        verification.verify(db, users[buyer].id, data, Thresholds())

    check(valid)
    check(repeated)
    check(repeated, method="SIMULATED")
    check(suspicious)
    check(suspicious, "buyer2")
    code_id = db.scalar(select(ProductCode.id).where(ProductCode.code_hash == identifiers.digest(revoked)))
    service.revoke(db, company_id, code_id, "Демонстрация отзыва из-за ошибки печати")
    check(revoked, "buyer2")


class PasswordRequired(DemoError):
    pass


def seed(connection: Connection, password: str | None) -> bool:
    if connection.scalar(select(func.current_database())) not in DATABASES:
        raise DemoError("Разрешены только базы pas_demo и pas_test.")
    connection.execute(text("SELECT pg_advisory_xact_lock(81273001)"))
    ids = {name: uuid5(NAMESPACE_URL, f"urn:pas:demo:{name}") for name in ACCOUNTS}
    existing = connection.scalar(select(func.count()).select_from(User).where(User.id.in_(ids.values())))
    if existing == len(ids):
        return False
    if connection.scalar(select(User.id).limit(1)) is not None:
        raise DemoError("База уже содержит другие или неполные данные. Изменений нет.")
    if password is None:
        raise PasswordRequired("Для создания демоданных нужен DEMO_PASSWORD.")
    if not 12 <= len(password) <= 128 or not password.strip():
        raise DemoError("Задайте DEMO_PASSWORD длиной 12–128 символов.")

    now = datetime.now(UTC)
    users = {
        key: User(id=ids[key], username=name, email=f"{key}@example.com", role=role,
                  password_hash=hasher.hash(password))
        for key, (name, role) in ACCOUNTS.items()
    }
    with ExitStack() as cleanup, connection.begin_nested(), Session(
        connection, join_transaction_mode="create_savepoint", expire_on_commit=False
    ) as db:
        db.add_all(users.values())
        for index, perfume in enumerate((True, False), 1):
            maker = users[f"maker{index}"]
            company = Manufacturer(
                user=maker, company_name=maker.username, country="Молдова", contact_info=maker.email,
                description="Учебная компания PAS", registration_info=f"DEMO-{index}",
                status="APPROVED", verified_at=now, created_at=now,
            )
            photo = _illustration(perfume)
            cleanup.callback(images.discard, photo)
            product = Product(
                manufacturer=company, country=company.country, name="Янтарный сад" if perfume else "Морская роса",
                category="Парфюмерия" if perfume else "Уход за кожей", brand="Vela" if perfume else "Niva",
                barcode="2000000000015" if perfume else "2000000000022",
                amount=50 if perfume else 80, unit="мл" if perfume else "г",
                description="Парфюмерная вода с нотами цитруса." if perfume else "Увлажняющий крем для лица.",
                image_url=photo,
            )
            batch = ProductBatch(
                product=product, batch_number=f"DEMO-{index}", quantity=100,
                production_date=now.date(), expiration_date=now.date() + timedelta(days=730),
            )
            db.add(batch)
            db.flush()
            _examples(db, batch, users)
        cleanup.pop_all()
    return True


def main() -> int:
    try:
        if make_url(database_url()).database not in DATABASES:
            raise DemoError("Разрешены только базы pas_demo и pas_test.")
        engine = build_engine()
        try:
            with engine.begin() as connection:
                created = seed(connection, os.environ.get("DEMO_PASSWORD"))
        finally:
            engine.dispose()
    except PasswordRequired as exc:
        print(exc)
        return 2
    except DemoError as exc:
        print(exc)
        return 1
    except Exception:
        print("Ошибка подготовки демоданных. Проверьте подключение, миграции и каталог фотографий.")
        return 1
    print("Демоданные созданы." if created else "Демоданные уже существуют. Изменений нет.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
