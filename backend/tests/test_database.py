import json
from datetime import date

from sqlalchemy import inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import (
    Airport, Facility, FacilityCategory, FeedbackReport, Floor, NavigationEdge, NavigationNode, Terminal,
)
from app.services.initialize_database import DATASET_ROOT, initialize_database
from support import BOM_FLOOR, BOM_PREFIX, FIXTURE_DATASET, SEED_COUNTS, TemporaryDatabase


class DatabaseTests(TemporaryDatabase):
    def test_create_tables_indexes_and_foreign_keys_per_connection(self):
        initialize_database(self.engine)
        schema = inspect(self.engine)
        self.assertEqual(set(schema.get_table_names()), set(SEED_COUNTS) | {"users", "auth_sessions"})
        for table, index in {
            "navigation_nodes": "ix_navigation_nodes_airport_floor",
            "navigation_edges": "ix_navigation_edges_airport_to",
            "facilities": "ix_facilities_category_id",
            "feedback_reports": "ix_feedback_reports_airport_created",
        }.items():
            self.assertIn(index, {item["name"] for item in schema.get_indexes(table)})
        with self.engine.connect() as first, self.engine.connect() as second:
            for connection in (first, second):
                self.assertEqual(connection.scalar(text("PRAGMA foreign_keys")), 1)

    def test_orm_relationships_with_second_airport(self):
        initialize_database(self.engine, self.combined_datasets())
        with Session(self.engine) as session:
            bom = session.get(Airport, "bom")
            fixture = session.get(Airport, "test-fictional")
            self.assertEqual([terminal.code for terminal in bom.terminals], ["T2"])
            self.assertEqual({terminal.code for terminal in fixture.terminals}, {"T2", "T3"})
            hall = session.get(Terminal, "test-fictional-t2")
            self.assertEqual({floor.level for floor in hall.floors}, {0, 1})
            self.assertEqual(hall.airport, fixture)
            upper = session.get(NavigationNode, "test-fictional-g1")
            self.assertEqual(upper.floor.terminal, hall)
            self.assertEqual({edge.kind for edge in upper.incoming_edges}, {"stairs", "escalator", "elevator"})
            self.assertEqual(upper.outgoing_edges, [])
            for edge in upper.incoming_edges:
                self.assertEqual(edge.from_node.id, "test-fictional-g0")
                self.assertEqual(edge.to_node, upper)
            facility, = upper.facilities
            self.assertEqual(facility.node, upper)
            self.assertEqual(
                {row.id for row in facility.category.facilities},
                {facility.id, "test-fictional-staff-facility"},
            )
            self.assertEqual(len(fixture.contacts), 1)
            self.assertEqual(len(fixture.procedures), 1)
            self.assertIsNone(fixture.contacts[0].phone)

    def test_primary_unique_and_foreign_keys(self):
        initialize_database(self.engine)
        invalid_rows = (
            Airport(id="bom", name="Duplicate", is_sample=True),
            Airport(id="duplicate-bom", name="Duplicate IATA", iata_code="BOM", is_sample=False),
            Terminal(id="dupe-t2", airport_id="bom", code="T2", name="Duplicate code"),
            FacilityCategory(id="dupe-category", name="entrance"),
            Facility(id="orphan", node_id="unknown", category_id="entrance", name="Orphan",
                     verification_status="illustrative"),
            Facility(id="wrong-category", node_id=BOM_PREFIX + "entrance-a", category_id="unknown",
                     name="Unknown category", verification_status="illustrative"),
            FeedbackReport(airport_id="unknown", kind="feedback", message="Synthetic", created_at_utc="2026-12-13T00:00:00Z"),
        )
        for row in invalid_rows:
            with self.subTest(row=type(row).__name__), self.assertRaises(IntegrityError):
                with Session(self.engine) as session, session.begin():
                    session.add(row)

    def test_composite_keys_reject_mismatched_airports(self):
        initialize_database(self.engine, self.combined_datasets())
        wrong_floor = Floor(id="foreign-floor", airport_id="test-fictional", terminal_id="bom-t2",
                            level=3, label="Bad", verification_status="illustrative")
        wrong_node = NavigationNode(id="foreign-node", airport_id="bom", floor_id="test-fictional-ground",
                                    x=0.5, y=0.5, access_zone="landside")
        wrong_edge = NavigationEdge(
            id="foreign-edge", airport_id="bom", from_node_id=BOM_PREFIX + "entrance-a",
            to_node_id="test-fictional-g0", kind="walk", cost_seconds=5, step_free_status="unknown",
            verification_status="illustrative",
        )
        foreign_origin = NavigationEdge(
            id="foreign-origin", airport_id="bom", from_node_id="test-fictional-g0",
            to_node_id=BOM_PREFIX + "entrance-a", kind="walk", cost_seconds=5, step_free_status="unknown",
            verification_status="illustrative",
        )
        for row in (wrong_floor, wrong_node, wrong_edge, foreign_origin):
            with self.subTest(row=row.id), self.assertRaises(IntegrityError):
                with Session(self.engine) as session, session.begin():
                    session.add(row)

    def test_navigation_value_constraints_and_duplicate_edges(self):
        initialize_database(self.engine)
        node = {"id": "bad-node", "airport_id": "bom", "floor_id": BOM_FLOOR, "access_zone": "landside",
                "x": 0.4, "y": 0.4}
        edge = {"id": "bad-edge", "airport_id": "bom", "from_node_id": BOM_PREFIX + "entrance-a",
                "to_node_id": BOM_PREFIX + "entrance-b", "kind": "walk", "cost_seconds": 4,
                "step_free_status": "unknown", "verification_status": "illustrative"}
        cases = {
            "outside map": NavigationNode(**(node | {"x": -0.1})),
            "unpaired location": NavigationNode(**(node | {"latitude": 19.0})),
            "invalid latitude": NavigationNode(**(node | {"latitude": 91, "longitude": 73})),
            "invalid zone": NavigationNode(**(node | {"access_zone": "other"})),
            "self loop": NavigationEdge(**(edge | {"to_node_id": edge["from_node_id"]})),
            "non-positive cost": NavigationEdge(**(edge | {"cost_seconds": 0})),
            "fractional cost": NavigationEdge(**(edge | {"cost_seconds": 1.5})),
            "unlabeled distance": NavigationEdge(**(edge | {"distance_m": 40})),
            "unverified source": NavigationEdge(**(edge | {"distance_m": 40, "distance_status": "verified"})),
            "invalid kind": NavigationEdge(**(edge | {"kind": "other"})),
            "invalid accessibility": NavigationEdge(**(edge | {"step_free_status": "maybe"})),
            "step-free stairs": NavigationEdge(**(edge | {"kind": "stairs", "step_free_status": "yes"})),
            "duplicate connection": NavigationEdge(**(edge | {"to_node_id": BOM_PREFIX + "landside-west"})),
        }
        for reason, row in cases.items():
            with self.subTest(reason=reason), self.assertRaises(IntegrityError):
                with Session(self.engine) as session, session.begin():
                    session.add(row)

    def test_verification_requires_status_source_and_date(self):
        initialize_database(self.engine)
        cases = (
            ({"verification_status": "unsupported"}, False),
            ({"verification_status": "verified"}, False),
            ({"verification_status": "verified", "source_url": "https://example.invalid/facilities"}, False),
            ({"verification_status": "verified", "source_url": "https://example.invalid/facilities",
              "verified_on": date(2026, 12, 13)}, True),
        )
        for fields, valid in cases:
            with self.subTest(fields=fields), Session(self.engine) as session:
                facility = Facility(id="test-verification", node_id=BOM_PREFIX + "entrance-a",
                                    category_id="entrance", name="Fixture", **fields)
                session.add(facility)
                if valid:
                    session.flush()
                else:
                    with self.assertRaises(IntegrityError):
                        session.flush()
                session.rollback()

    def test_feedback_kinds_and_airport_required_for_corrections(self):
        initialize_database(self.engine)
        stamp = "2026-12-13T00:00:00Z"
        with Session(self.engine) as session, session.begin():
            rows = [
                FeedbackReport(kind="feedback", message="Synthetic", created_at_utc=stamp),
                FeedbackReport(kind="bug", message="Synthetic", created_at_utc=stamp),
                FeedbackReport(airport_id="bom", kind="incorrect_airport_info", message="Synthetic", created_at_utc=stamp),
            ]
            session.add_all(rows)
            session.flush()
            self.assertTrue(all(row.id is not None for row in rows))
            self.assertEqual(session.get(Airport, "bom").feedback_reports, [rows[-1]])
        for kind, message in (("incorrect_airport_info", "Synthetic"), ("other", "Synthetic"), ("feedback", "  ")):
            with self.subTest(kind=kind, message=message), self.assertRaises(IntegrityError):
                with Session(self.engine) as session, session.begin():
                    session.add(FeedbackReport(kind=kind, message=message, created_at_utc=stamp))

    def test_initialization_is_repeatable_and_recovers_missing_rows(self):
        initialize_database(self.engine)
        self.assertEqual(self.table_counts(), SEED_COUNTS)
        with Session(self.engine) as session, session.begin():
            session.get(Airport, "bom").name = "Local label to preserve"
            session.delete(session.get(Facility, BOM_PREFIX + "facility-charging-west"))
            session.add(FeedbackReport(kind="feedback", message="Preserve this",
                                       created_at_utc="2026-12-13T00:00:00Z"))
        self.engine.dispose()
        for _ in range(2):
            initialize_database(self.engine)
        self.assertEqual(self.table_counts(), SEED_COUNTS | {"feedback_reports": 1})
        with Session(self.engine) as session:
            self.assertEqual(session.get(Airport, "bom").name, "Local label to preserve")
            self.assertEqual(session.scalars(select(FeedbackReport)).one().message, "Preserve this")

    def test_database_file_loss_restores_original_bundled_ids(self):
        initialize_database(self.engine)
        with Session(self.engine) as session, session.begin():
            original_ids = set(session.scalars(select(NavigationNode.id)))
            session.get(Airport, "bom").name = "Edited only in SQLite"
            session.add(FeedbackReport(kind="bug", message="Temporary demo report",
                                       created_at_utc="2026-12-13T00:00:00Z"))
        self.engine.dispose()
        self.db_path.unlink()
        initialize_database(self.engine)
        self.assertEqual(self.table_counts(), SEED_COUNTS)
        with Session(self.engine) as session:
            self.assertEqual(set(session.scalars(select(NavigationNode.id))), original_ids)
            self.assertEqual(session.get(Airport, "bom").name, "Chhatrapati Shivaji Maharaj International Airport")

    def test_all_bundles_roll_back_on_late_invalid_insert(self):
        root = self.combined_datasets()
        broken = json.loads(FIXTURE_DATASET.read_text(encoding="utf-8"))
        broken["facilities"][-1]["category_id"] = "absent-category"
        self.write_bundle(root, "fictional", broken)
        with self.assertRaises(IntegrityError):
            initialize_database(self.engine, root)
        self.assertTrue(all(count == 0 for count in self.table_counts().values()))

    def test_conflicting_identity_does_not_overwrite_or_partially_seed(self):
        initialize_database(self.engine)
        root = self.combined_datasets()
        bom = json.loads((DATASET_ROOT / "bom" / "dataset.json").read_text(encoding="utf-8"))
        bom["terminals"][0]["code"] = "DIFFERENT"
        self.write_bundle(root, "bom", bom)
        with self.assertRaisesRegex(ValueError, "conflicting identity"):
            initialize_database(self.engine, root)
        self.assertEqual(self.table_counts(), SEED_COUNTS)

    def test_invalid_bundled_values_for_existing_id_roll_back_missing_rows(self):
        initialize_database(self.engine)
        facility_id = BOM_PREFIX + "facility-entrance-a"
        with Session(self.engine) as session, session.begin():
            session.delete(session.get(Facility, facility_id))
        root = self.combined_datasets()
        bom = json.loads((DATASET_ROOT / "bom" / "dataset.json").read_text(encoding="utf-8"))
        bom["facilities"][-1]["verification_status"] = "unsupported"
        self.write_bundle(root, "bom", bom)
        with self.assertRaises(IntegrityError):
            initialize_database(self.engine, root)
        self.assertEqual(self.table_counts(), SEED_COUNTS | {"facilities": SEED_COUNTS["facilities"] - 1})
        with Session(self.engine) as session:
            self.assertIsNone(session.get(Facility, facility_id))

    def test_bad_graph_edges_roll_back_and_never_repair_by_overwriting(self):
        root = self.root / "datasets"
        bom = json.loads((DATASET_ROOT / "bom" / "dataset.json").read_text(encoding="utf-8"))
        checkpoint = bom["navigation_edges"][-1]
        cases = (
            {"kind": "walk"},
            {"from_node_id": BOM_PREFIX + "entrance-a"},
            {"from_node_id": checkpoint["to_node_id"], "to_node_id": checkpoint["from_node_id"]},
            {"kind": "elevator", "to_node_id": BOM_PREFIX + "entrance-a"},
        )
        for edit in cases:
            with self.subTest(edit=edit):
                self.write_bundle(root, "bom", bom | {"navigation_edges": [
                    *bom["navigation_edges"][:-1], checkpoint | edit,
                ]})
                with self.assertRaisesRegex(ValueError, "floor or access-zone rules"):
                    initialize_database(self.engine, root)
                self.assertTrue(all(count == 0 for count in self.table_counts().values()))
