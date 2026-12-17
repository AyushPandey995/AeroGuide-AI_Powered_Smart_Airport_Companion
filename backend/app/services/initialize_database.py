import json
from datetime import date
from pathlib import Path

from sqlalchemy import Engine, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from ..models import (
    Airport, AirportProcedure, Base, EmergencyContact, Facility, FacilityCategory, Floor,
    NavigationEdge, NavigationNode, Terminal,
)

DATASET_ROOT = Path(__file__).resolve().parents[1] / "data" / "airports"

# Fields that define a seed row's identity or ownership. Other fields may be edited locally.
SEED_TABLES = (
    (Airport, ("iata_code", "is_sample")),
    (FacilityCategory, ()),
    (Terminal, ("airport_id", "code")),
    (Floor, ("airport_id", "terminal_id", "level")),
    (NavigationNode, ("airport_id", "floor_id", "access_zone")),
    (NavigationEdge, ("airport_id", "from_node_id", "to_node_id", "kind")),
    (Facility, ("node_id", "category_id")),
    (EmergencyContact, ("airport_id", "code")),
    (AirportProcedure, ("airport_id", "code")),
)


def initialize_database(engine: Engine, dataset_root: Path = DATASET_ROOT) -> None:
    single_bundle = dataset_root / "dataset.json"
    bundles = [single_bundle] if single_bundle.is_file() else sorted(dataset_root.glob("*/dataset.json"))
    if not bundles:
        raise ValueError(f"No airport datasets found under {dataset_root}")
    Base.metadata.create_all(engine)

    with Session(engine) as session, session.begin():
        loaded_airports = set()
        for path in bundles:
            try:
                with path.open(encoding="utf-8") as dataset:
                    bundle = json.load(dataset)
                airport_id = load_bundle(session, bundle)
                if airport_id in loaded_airports:
                    raise ValueError(f"Multiple bundles declare airport {airport_id!r}")
                loaded_airports.add(airport_id)
                validate_navigation_edges(session, airport_id)
            except (KeyError, TypeError, ValueError) as error:
                raise ValueError(f"Invalid airport dataset {path}: {error}") from error


def load_bundle(session: Session, bundle: dict) -> str:
    allowed_tables = {model.__tablename__ for model, _ in SEED_TABLES}
    if bundle.keys() - allowed_tables:
        raise ValueError(f"Unknown dataset tables: {sorted(bundle.keys() - allowed_tables)}")
    airport, = bundle["airports"]
    airport_id = airport["id"]

    for model, identity_columns in SEED_TABLES:
        rows = bundle.get(model.__tablename__, [])
        seen_ids = set()
        for values in rows:
            row = dict(values)
            record_id = row["id"]
            if not isinstance(record_id, str) or not record_id.strip() or record_id in seen_ids:
                raise ValueError(f"Invalid or repeated ID {record_id!r} in {model.__tablename__}")
            seen_ids.add(record_id)
            if "airport_id" in identity_columns and row["airport_id"] != airport_id:
                raise ValueError(f"{record_id!r} belongs to a different airport")
            unexpected_fields = row.keys() - model.__table__.columns.keys()
            if unexpected_fields:
                raise ValueError(f"Unknown fields for {record_id!r}: {sorted(unexpected_fields)}")
            for field in ("name", "code"):
                if field in row and (not isinstance(row[field], str) or not row[field].strip()):
                    raise ValueError(f"{record_id!r} has an empty or invalid {field}")
            if model is Facility:
                node = session.get(NavigationNode, row["node_id"])
                if node is None or node.airport_id != airport_id:
                    raise ValueError(f"Facility {record_id!r} must reference a node in {airport_id!r}")
            for field in ("verified_on", "identity_verified_on"):
                if row.get(field) is not None:
                    row[field] = date.fromisoformat(row[field])
            if model is Floor and row.get("calibration_json") is not None:
                calibration = row["calibration_json"]
                if not isinstance(calibration, dict) or not (calibration.get("source_url") or "").startswith("https://"):
                    raise ValueError(f"Calibration for {record_id!r} requires a source and review date")
                date.fromisoformat(calibration["verified_on"])
            if model in (EmergencyContact, AirportProcedure) and not airport["is_sample"]:
                if not ((row.get("source_url") or "").startswith("https://") and row.get("verified_on")):
                    raise ValueError(f"{record_id!r} requires an official source and review date")
                if model is EmergencyContact and not row.get("phone"):
                    raise ValueError(f"{record_id!r} has no verified phone number")

            existing = session.get(model, record_id)
            if existing is not None and any(getattr(existing, field) != row.get(field) for field in identity_columns):
                raise ValueError(f"Existing {model.__tablename__} record {record_id!r} has conflicting identity")
            # Skip only duplicate IDs. Other constraint violations must abort the seed transaction.
            session.execute(insert(model).values(**row).on_conflict_do_nothing(index_elements=[model.id]))
    return airport_id


def validate_navigation_edges(session: Session, airport_id: str) -> None:
    checkpoint_nodes = set(session.scalars(
        select(Facility.node_id).join(NavigationNode).where(
            NavigationNode.airport_id == airport_id, Facility.category_id == "security-checkpoint",
        )
    ))
    edges = session.scalars(select(NavigationEdge).where(NavigationEdge.airport_id == airport_id))
    for edge in edges:
        start, end = edge.from_node, edge.to_node
        if edge.kind == "checkpoint":
            valid = (
                start.id in checkpoint_nodes and start.floor_id == end.floor_id
                and (start.access_zone, end.access_zone) == ("landside", "screened")
            )
        elif edge.kind == "walk":
            valid = start.floor_id == end.floor_id and start.access_zone == end.access_zone
        else:
            valid = (
                start.floor_id != end.floor_id
                and start.floor.terminal_id == end.floor.terminal_id
                and start.access_zone == end.access_zone
            )
        if not valid:
            raise ValueError(f"Edge {edge.id!r} violates floor or access-zone rules")
