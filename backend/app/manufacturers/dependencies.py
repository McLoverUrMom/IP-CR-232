from typing import Annotated

from fastapi import Depends, HTTPException

from app.auth.dependencies import Db, current_user
from app.models import Manufacturer, ManufacturerStatus, User, UserRole

from .service import company_for


def approved_manufacturer(
    db: Db, user: Annotated[User, Depends(current_user)]
) -> Manufacturer:
    company = company_for(db, user.id)
    if (user.role != UserRole.MANUFACTURER or company is None
            or company.status != ManufacturerStatus.APPROVED):
        raise HTTPException(403, "Доступ к операциям производителя закрыт.")
    return company
