from __future__ import annotations

from sqlalchemy import CheckConstraint, ForeignKey, ForeignKeyConstraint, Index, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base, VerificationFields, verification_constraint


class NavigationNode(Base):
    __tablename__ = "navigation_nodes"
    __table_args__ = (
        ForeignKeyConstraint(
            ["airport_id", "floor_id"], ["floors.airport_id", "floors.id"], ondelete="RESTRICT"
        ),
        UniqueConstraint("airport_id", "id"),
        Index("ix_navigation_nodes_airport_floor", "airport_id", "floor_id"),
        CheckConstraint("x BETWEEN 0 AND 1 AND y BETWEEN 0 AND 1", name="ck_navigation_nodes_svg"),
        CheckConstraint(
            "(latitude IS NULL AND longitude IS NULL) OR "
            "(latitude IS NOT NULL AND longitude IS NOT NULL AND "
            "latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)",
            name="ck_navigation_nodes_geographic",
        ),
        CheckConstraint("access_zone IN ('landside', 'screened', 'restricted')", name="ck_navigation_nodes_zone"),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    airport_id: Mapped[str] = mapped_column(Text)
    floor_id: Mapped[str] = mapped_column(Text)
    label: Mapped[str | None] = mapped_column(Text)
    x: Mapped[float]
    y: Mapped[float]
    latitude: Mapped[float | None]
    longitude: Mapped[float | None]
    access_zone: Mapped[str] = mapped_column(Text)

    floor: Mapped[Floor] = relationship(back_populates="nodes")
    facilities: Mapped[list[Facility]] = relationship(back_populates="node", passive_deletes="all")
    outgoing_edges: Mapped[list[NavigationEdge]] = relationship(
        primaryjoin="NavigationNode.id == foreign(NavigationEdge.from_node_id)", back_populates="from_node",
        passive_deletes="all",
    )
    incoming_edges: Mapped[list[NavigationEdge]] = relationship(
        primaryjoin="NavigationNode.id == foreign(NavigationEdge.to_node_id)", back_populates="to_node",
        passive_deletes="all",
    )


class NavigationEdge(VerificationFields, Base):
    __tablename__ = "navigation_edges"
    __table_args__ = (
        ForeignKeyConstraint(
            ["airport_id", "from_node_id"], ["navigation_nodes.airport_id", "navigation_nodes.id"],
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["airport_id", "to_node_id"], ["navigation_nodes.airport_id", "navigation_nodes.id"],
            ondelete="RESTRICT",
        ),
        UniqueConstraint("airport_id", "from_node_id", "to_node_id", "kind"),
        Index("ix_navigation_edges_airport_to", "airport_id", "to_node_id"),
        CheckConstraint("from_node_id != to_node_id", name="ck_navigation_edges_distinct"),
        CheckConstraint("typeof(cost_seconds) = 'integer' AND cost_seconds > 0", name="ck_navigation_edges_cost"),
        CheckConstraint(
            "kind IN ('walk', 'stairs', 'elevator', 'escalator', 'checkpoint')", name="ck_navigation_edges_kind"
        ),
        CheckConstraint(
            "(distance_m IS NULL AND distance_status IS NULL) OR "
            "(typeof(distance_m) IN ('integer', 'real') AND distance_m > 0 AND distance_status IS NOT NULL "
            "AND distance_status IN ('estimated', 'verified'))",
            name="ck_navigation_edges_distance",
        ),
        CheckConstraint(
            "distance_status != 'verified' OR "
            "(source_url IS NOT NULL AND source_url LIKE 'https://_%' AND verified_on IS NOT NULL)",
            name="ck_navigation_edges_distance_source",
        ),
        CheckConstraint("step_free_status IN ('yes', 'no', 'unknown')", name="ck_navigation_edges_step_free"),
        CheckConstraint("kind NOT IN ('stairs', 'escalator') OR step_free_status != 'yes'", name="ck_edge_stairs"),
        verification_constraint("navigation_edges"),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    airport_id: Mapped[str] = mapped_column(Text)
    from_node_id: Mapped[str] = mapped_column(Text)
    to_node_id: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(Text)
    cost_seconds: Mapped[int]
    distance_m: Mapped[float | None]
    distance_status: Mapped[str | None] = mapped_column(Text)
    step_free_status: Mapped[str] = mapped_column(Text)

    from_node: Mapped[NavigationNode] = relationship(
        primaryjoin="foreign(NavigationEdge.from_node_id) == NavigationNode.id", back_populates="outgoing_edges"
    )
    to_node: Mapped[NavigationNode] = relationship(
        primaryjoin="foreign(NavigationEdge.to_node_id) == NavigationNode.id", back_populates="incoming_edges"
    )


class FacilityCategory(Base):
    __tablename__ = "facility_categories"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text(collation="NOCASE"), unique=True)

    facilities: Mapped[list[Facility]] = relationship(back_populates="category", passive_deletes="all")


class Facility(VerificationFields, Base):
    __tablename__ = "facilities"
    __table_args__ = (verification_constraint("facilities"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    node_id: Mapped[str] = mapped_column(ForeignKey("navigation_nodes.id", ondelete="RESTRICT"), index=True)
    category_id: Mapped[str] = mapped_column(ForeignKey("facility_categories.id", ondelete="RESTRICT"), index=True)
    name: Mapped[str] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)

    node: Mapped[NavigationNode] = relationship(back_populates="facilities")
    category: Mapped[FacilityCategory] = relationship(back_populates="facilities")
