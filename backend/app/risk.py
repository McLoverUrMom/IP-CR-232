from dataclasses import dataclass
import os

from app.models import CodeStatus, RiskLevel, VerificationResult as Result


@dataclass(frozen=True)
class Thresholds:
    medium_accounts: int = 2
    medium_day_checks: int = 5
    high_hour_checks: int = 10
    high_day_accounts: int = 5

    @classmethod
    def configured(cls):
        values = {}
        for field, default in vars(cls()).items():
            key = "RISK_" + field.upper()
            try:
                value = int(os.getenv(key, str(default)))
                if value < 2:
                    raise ValueError
            except ValueError:
                raise ValueError(f"{key} must be an integer >= 2") from None
            values[field] = value
        return cls(**values)


@dataclass(frozen=True)
class Counts:
    total: int
    accounts: int
    day_checks: int
    hour_checks: int
    day_accounts: int


@dataclass(frozen=True)
class Assessment:
    result: Result
    level: RiskLevel | None = None
    reason: str | None = None


def assess(status: CodeStatus, counts: Counts, limits: Thresholds) -> Assessment:
    if status == CodeStatus.REVOKED:
        return Assessment(Result.REVOKED)
    high, medium = [], []
    if counts.hour_checks >= limits.high_hour_checks:
        high.append(f"Проверок за последний час — {counts.hour_checks}.")
    if counts.day_accounts >= limits.high_day_accounts:
        high.append(f"Разных аккаунтов за последние 24 часа — {counts.day_accounts}.")
    if counts.accounts >= limits.medium_accounts:
        medium.append(f"Разных аккаунтов за всё время — {counts.accounts}.")
    if counts.day_checks >= limits.medium_day_checks:
        medium.append(f"Проверок за последние 24 часа — {counts.day_checks}.")
    if high or medium:
        return Assessment(Result.SUSPICIOUS, RiskLevel.HIGH if high else RiskLevel.MEDIUM,
                          " ".join(high or medium))
    return Assessment(Result.VALID if counts.total == 1 else Result.REPEATED, RiskLevel.LOW)
