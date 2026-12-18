import logging
from io import BytesIO
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import HTTPException, UploadFile
from PIL import Image, ImageOps

ROOT = Path("/srv/photos")
LIMIT = 5 * 1024 * 1024
PREFIX = "/products/photos/"


def store(upload: UploadFile) -> str:
    raw = upload.file.read(LIMIT + 1)
    if len(raw) > LIMIT:
        raise HTTPException(413, "Фотография должна быть не больше 5 МиБ.")
    try:
        with Image.open(BytesIO(raw), formats=("JPEG", "PNG", "WEBP")) as image:
            if image.width * image.height > 16_000_000 or getattr(image, "is_animated", False):
                raise ValueError
            image.load()
            photo = ImageOps.exif_transpose(image).convert("RGBA")
            photo.thumbnail((2048, 2048))
            canvas = Image.new("RGB", photo.size, "white")
            canvas.paste(photo, mask=photo.getchannel("A"))
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as exc:
        raise HTTPException(422, "Нужна фотография JPEG, PNG или WebP до 16 Мп без анимации.") from exc

    filename = f"{uuid4()}.jpg"
    path = ROOT / filename
    try:
        with path.open("xb") as handle:
            canvas.save(handle, "JPEG", quality=90)
    except FileExistsError:
        raise HTTPException(503, "Повторите загрузку.") from None
    except OSError:
        discard(PREFIX + filename)
        raise HTTPException(503, "Не удалось сохранить фотографию.") from None
    return PREFIX + filename


def discard(url: str):
    try:
        key = UUID(url.removeprefix(PREFIX).removesuffix(".jpg"))
        if url == f"{PREFIX}{key}.jpg":
            (ROOT / f"{key}.jpg").unlink(missing_ok=True)
    except ValueError:
        return
    except OSError:
        logging.getLogger(__name__).warning("Не удалось удалить старую фотографию")
