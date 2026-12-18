from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError

from app.admin_users import router as users_router
from app.auth.limits import AuthLimiter
from app.auth.routes import router as auth_router
from app.auth.security import signing_key
from app.batches.routes import router as batches_router
from app.codes.routes import admin_router as admin_codes_router, router as codes_router
from app.config import cors_origins
from app.database import build_engine
from app.health import router
from app.history import router as history_router
from app.manufacturers.routes import router as manufacturers_router
from app.products.routes import router as products_router
from app.risk import Thresholds
from app.statistics import router as statistics_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    signing_key()
    app.state.risk_thresholds = Thresholds.configured()
    app.state.auth_limiter = AuthLimiter()
    engine = build_engine()
    app.state.engine = engine
    try:
        yield
    finally:
        engine.dispose()


app = FastAPI(title="Product Authenticity Scanner", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware, allow_origins=cors_origins(), allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH"], allow_headers=["X-PAS-Request", "Content-Type"],
)
app.include_router(router)
app.include_router(auth_router)
app.include_router(manufacturers_router)
app.include_router(products_router)
app.include_router(batches_router)
app.include_router(codes_router)
app.include_router(admin_codes_router)
app.include_router(history_router)
app.include_router(users_router)
app.include_router(statistics_router)


@app.exception_handler(RequestValidationError)
async def invalid_request(request: Request, exc: RequestValidationError):
    error = exc.errors()[0]
    messages = {
        "email": "Проверьте адрес электронной почты.",
        "username": "Введите имя длиной от 2 до 60 символов.",
        "password": "Проверьте длину пароля.",
        "password_confirm": "Проверьте подтверждение пароля.",
        "company_name": "Укажите название компании (до 160 символов).",
        "image": "Загрузите фотографию товара.",
        "barcode": "Проверьте формат и контрольную цифру EAN-13.",
        "batch_number": "Введите номер партии длиной от 1 до 100 символов.",
        "quantity": "Количество должно быть целым числом от 1 до 2 147 483 647.",
        "product_id": "Проверьте выбранный товар.",
        "production_date": "Укажите дату производства в формате ГГГГ-ММ-ДД.",
        "expiration_date": "Укажите дату окончания срока годности в формате ГГГГ-ММ-ДД.",
        "description": "Добавьте описание компании (до 2000 символов).",
        "country": "Укажите страну регистрации (до 100 символов).",
        "contact_info": "Укажите контактные данные (до 500 символов).",
        "website": "Введите адрес сайта с http:// или https:// без логина и пароля.",
        "registration_info": "Введите регистрационные сведения (до 2000 символов).",
        "rejection_reason": "Укажите причину отклонения (до 1000 символов).",
    }
    detail = messages.get(error["loc"][-1], "Проверьте заполнение полей.")
    if request.url.path.startswith("/codes"):
        detail = {
            "reason": "Укажите причину отзыва без PAS-ID (до 1000 символов).",
            "batch_id": "Проверьте выбранную партию.",
            "code": "Введите PAS-ID длиной до 256 символов.",
            "input_method": "Выберите ручной ввод или имитацию сканирования.",
            "formats": "Выберите форматы CSV, PNG или PDF без повторов.",
            "quantity": "Укажите целое количество кодов от 1 до 1000.",
        }.get(error["loc"][-1], detail)
    if request.url.path.startswith("/products"):
        detail = {
            "description": "Укажите описание товара до 4000 символов.",
            "amount": "Укажите положительное число до 9 целых и 3 дробных знаков.",
            "unit": "Выберите мл, л, г или кг.",
            "category": "Выберите категорию товара.",
        }.get(error["loc"][-1], detail)
    if error["type"] == "value_error" and error["loc"] == ("body",) and request.url.path == "/auth/register":
        detail = "Проверьте пароль и его подтверждение."
    if error["loc"] == ("body",) and request.url.path.startswith("/admin/manufacturers/"):
        detail = "Причина обязательна только при отклонении заявки."
    return JSONResponse({"detail": detail}, status_code=422)


@app.exception_handler(SQLAlchemyError)
async def database_error(request: Request, exc: SQLAlchemyError):
    return JSONResponse({"detail": "База данных временно недоступна."}, status_code=503)
