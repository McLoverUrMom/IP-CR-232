from enum import StrEnum


class UserRole(StrEnum):
    BUYER = "BUYER"
    MANUFACTURER = "MANUFACTURER"
    ADMIN = "ADMIN"


class UserStatus(StrEnum):
    ACTIVE = "ACTIVE"
    BLOCKED = "BLOCKED"


class ManufacturerStatus(StrEnum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    SUSPENDED = "SUSPENDED"


class ProductStatus(StrEnum):
    ACTIVE = "ACTIVE"
    ARCHIVED = "ARCHIVED"


class CodeStatus(StrEnum):
    ACTIVE = "ACTIVE"
    REVOKED = "REVOKED"


class VerificationResult(StrEnum):
    VALID = "VALID"
    REPEATED = "REPEATED"
    SUSPICIOUS = "SUSPICIOUS"
    NOT_FOUND = "NOT_FOUND"
    REVOKED = "REVOKED"
    INVALID_FORMAT = "INVALID_FORMAT"


class InputMethod(StrEnum):
    MANUAL = "MANUAL"
    SIMULATED = "SIMULATED"


class RiskLevel(StrEnum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
