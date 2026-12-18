from collections import deque
from math import ceil
from threading import Lock
from time import monotonic

from fastapi import HTTPException, Request


class AuthLimiter:

    def __init__(self):
        self._lock = Lock()
        self._windows: dict[tuple[str, str], deque[float]] = {}

    def check(self, ip: str, route: str, limit: int, window: int = 60) -> None:
        with self._lock:
            now = monotonic()
            if len(self._windows) >= 1024:
                self._windows = {
                    k: v for k, v in self._windows.items() if v[-1] > now - window
                }
            entries = self._windows.setdefault((ip, route), deque())
            while entries and entries[0] <= now - window:
                entries.popleft()
            if len(entries) >= limit:
                retry = max(1, ceil(entries[0] + window - now))
                raise HTTPException(
                    429, f"Слишком много запросов. Повторите через {retry} с.",
                    headers={"Retry-After": str(retry)},
                )
            entries.append(now)


def limit_auth(request: Request) -> None:
    ip = request.client.host if request.client else "unknown"
    path = request.url.path
    request.app.state.auth_limiter.check(ip, path, 5 if path == "/auth/register" else 10)
