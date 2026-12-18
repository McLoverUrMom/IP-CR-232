import os


def database_url() -> str:
    return os.environ["DATABASE_URL"]


def cors_origins() -> list[str]:
    origins = os.getenv("CORS_ORIGINS", "http://localhost:5173")
    return [origin.strip() for origin in origins.split(",") if origin.strip()]
