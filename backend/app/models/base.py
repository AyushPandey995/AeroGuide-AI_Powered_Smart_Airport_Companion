from datetime import date

from sqlalchemy import CheckConstraint, Date, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class VerificationFields:
    verification_status: Mapped[str] = mapped_column(Text)
    source_url: Mapped[str | None] = mapped_column(Text)
    verified_on: Mapped[date | None] = mapped_column(Date)


def verification_constraint(table_name: str) -> CheckConstraint:
    return CheckConstraint(
        "verification_status IN ('verified', 'illustrative') AND "
        "(verification_status != 'verified' OR "
        "(source_url IS NOT NULL AND source_url LIKE 'https://_%' AND verified_on IS NOT NULL))",
        name=f"ck_{table_name}_verification",
    )
