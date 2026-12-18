from typing import Literal

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel
from sqlalchemy.exc import SQLAlchemyError

from app.database import check_database

router = APIRouter(prefix="/health", tags=["Health"])


class Health(BaseModel):
    status: Literal["ok", "unavailable"]


@router.get("")
def health() -> Health:
    return Health(status="ok")


@router.get("/db", responses={503: {"model": Health}})
def database_health(request: Request, response: Response) -> Health:
    try:
        if check_database(request.app.state.engine):
            return Health(status="ok")
    except SQLAlchemyError:
        pass

    response.status_code = 503
    return Health(status="unavailable")
