import sys
from getpass import getpass

from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import build_engine

from .schemas import Registration
from .service import AdminExists, EmailTaken, create_account


def main() -> int:
    if not sys.stdin.isatty():
        print("Запустите команду в интерактивном терминале.")
        return 1
    try:
        data = Registration(
            username=input("Имя администратора: "),
            email=input("Электронная почта: "),
            password=getpass("Пароль (12–128 символов): "),
            password_confirm=getpass("Повторите пароль: "),
        )
        engine = build_engine()
        try:
            with Session(engine) as db:
                create_account(db, data, first_admin=True)
        finally:
            engine.dispose()
    except ValidationError:
        print("Проверьте имя (2–60 символов), почту и совпадение паролей.")
    except AdminExists:
        print("Первый администратор уже создан.")
    except EmailTaken:
        print("Эта почта уже занята. Права существующего пользователя не изменены.")
    except SQLAlchemyError:
        print("Не удалось создать администратора. Проверьте подключение и миграции.")
    except (KeyboardInterrupt, EOFError):
        print("Операция отменена.")
    else:
        print("Администратор создан.")
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
