from __future__ import annotations

from datetime import date

from sqlalchemy import JSON, Boolean, CheckConstraint, Date, ForeignKey, ForeignKeyConstraint, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base, VerificationFields, verification_constraint


class Airport(Base):
    __tablename__ = "airports"
    __table_args__ = (
        CheckConstraint("iata_code GLOB '[A-Z][A-Z][A-Z]'", name="ck_airports_iata"),
        CheckConstraint("NOT is_sample OR iata_code IS NULL", name="ck_airports_sample_iata"),
        CheckConstraint(
            "(identity_source_url IS NULL AND identity_verified_on IS NULL) OR "
            "(identity_source_url IS NOT NULL AND identity_source_url LIKE 'https://_%' "
            "AND identity_verified_on IS NOT NULL)",
            name="ck_airports_identity_source",
        ),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    iata_code: Mapped[str | None] = mapped_column(Text, unique=True)
    is_sample: Mapped[bool] = mapped_column(Boolean(create_constraint=True, name="ck_airports_is_sample"))
    identity_source_url: Mapped[str | None] = mapped_column(Text)
    identity_verified_on: Mapped[date | None] = mapped_column(Date)

    terminals: Mapped[list[Terminal]] = relationship(back_populates="airport", passive_deletes="all")
    contacts: Mapped[list[EmergencyContact]] = relationship(back_populates="airport", passive_deletes="all")
    procedures: Mapped[list[AirportProcedure]] = relationship(back_populates="airport", passive_deletes="all")
    feedback_reports: Mapped[list[FeedbackReport]] = relationship(back_populates="airport", passive_deletes="all")


class Terminal(Base):
    __tablename__ = "terminals"
    __table_args__ = (
        UniqueConstraint("airport_id", "id"),
        UniqueConstraint("airport_id", "code"),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    airport_id: Mapped[str] = mapped_column(ForeignKey("airports.id", ondelete="RESTRICT"))
    code: Mapped[str] = mapped_column(Text)
    name: Mapped[str] = mapped_column(Text)

    airport: Mapped[Airport] = relationship(back_populates="terminals")
    floors: Mapped[list[Floor]] = relationship(back_populates="terminal", passive_deletes="all")


class Floor(VerificationFields, Base):
    __tablename__ = "floors"
    __table_args__ = (
        ForeignKeyConstraint(
            ["airport_id", "terminal_id"], ["terminals.airport_id", "terminals.id"], ondelete="RESTRICT"
        ),
        UniqueConstraint("airport_id", "id"),
        UniqueConstraint("airport_id", "terminal_id", "level"),
        verification_constraint("floors"),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    airport_id: Mapped[str] = mapped_column(Text)
    terminal_id: Mapped[str] = mapped_column(Text)
    level: Mapped[int]
    label: Mapped[str] = mapped_column(Text)
    map_asset_key: Mapped[str | None] = mapped_column(Text)
    calibration_json: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))

    terminal: Mapped[Terminal] = relationship(back_populates="floors")
    nodes: Mapped[list[NavigationNode]] = relationship(back_populates="floor", passive_deletes="all")
