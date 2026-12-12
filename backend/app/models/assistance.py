from __future__ import annotations

from datetime import date

from sqlalchemy import CheckConstraint, Date, ForeignKey, Index, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base


class EmergencyContact(Base):
    __tablename__ = "emergency_contacts"
    __table_args__ = (
        UniqueConstraint("airport_id", "code"),
        CheckConstraint(
            "phone IS NULL OR (length(trim(phone)) > 0 AND source_url IS NOT NULL "
            "AND source_url LIKE 'https://_%' AND verified_on IS NOT NULL)",
            name="ck_emergency_contacts_phone_source",
        ),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    airport_id: Mapped[str] = mapped_column(ForeignKey("airports.id", ondelete="RESTRICT"))
    code: Mapped[str] = mapped_column(Text)
    label: Mapped[str] = mapped_column(Text)
    phone: Mapped[str | None] = mapped_column(Text)
    source_url: Mapped[str | None] = mapped_column(Text)
    verified_on: Mapped[date | None] = mapped_column(Date)

    airport: Mapped[Airport] = relationship(back_populates="contacts")


class AirportProcedure(Base):
    __tablename__ = "airport_procedures"
    __table_args__ = (
        UniqueConstraint("airport_id", "code"),
        Index("ix_airport_procedures_airport_category", "airport_id", "category"),
        CheckConstraint(
            "category IN ('arrival', 'departure', 'connection', 'general')", name="ck_airport_procedures_category"
        ),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    airport_id: Mapped[str] = mapped_column(ForeignKey("airports.id", ondelete="RESTRICT"))
    code: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(Text)
    title: Mapped[str] = mapped_column(Text)
    instructions: Mapped[str] = mapped_column(Text)
    source_url: Mapped[str | None] = mapped_column(Text)
    verified_on: Mapped[date | None] = mapped_column(Date)

    airport: Mapped[Airport] = relationship(back_populates="procedures")


class FeedbackReport(Base):
    __tablename__ = "feedback_reports"
    __table_args__ = (
        Index("ix_feedback_reports_airport_created", "airport_id", "created_at_utc"),
        CheckConstraint("kind IN ('feedback', 'bug', 'incorrect_airport_info')", name="ck_feedback_reports_kind"),
        CheckConstraint(
            "kind != 'incorrect_airport_info' OR airport_id IS NOT NULL", name="ck_feedback_reports_airport"
        ),
        CheckConstraint("length(trim(message)) BETWEEN 1 AND 2000", name="ck_feedback_reports_message"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    airport_id: Mapped[str | None] = mapped_column(ForeignKey("airports.id", ondelete="RESTRICT"))
    kind: Mapped[str] = mapped_column(Text)
    message: Mapped[str] = mapped_column(Text)
    created_at_utc: Mapped[str] = mapped_column(Text)

    airport: Mapped[Airport | None] = relationship(back_populates="feedback_reports")
