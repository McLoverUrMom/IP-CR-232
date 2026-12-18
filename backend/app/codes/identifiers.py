import hashlib
import re
import secrets

_FORMAT = re.compile(r"(?:[0-9A-Fa-f]{32}|[0-9A-Fa-f]{8}(?:-[0-9A-Fa-f]{8}){3})")


def contains_identifier(value: str) -> bool:
    return _FORMAT.search(value) is not None


def generate() -> str:
    value = secrets.token_bytes(16).hex().upper()
    return "-".join(value[i:i + 8] for i in range(0, 32, 8))


def normalize(value: str) -> str:
    value = value.strip()
    if not _FORMAT.fullmatch(value):
        raise ValueError("Некорректный формат PAS-ID.")
    return value.replace("-", "").upper()


def digest(value: str) -> bytes:
    return hashlib.sha256(normalize(value).encode("utf-8")).digest()
