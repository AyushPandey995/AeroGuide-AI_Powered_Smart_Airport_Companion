import json
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import create_database_engine
from app.models import Facility, NavigationEdge, NavigationNode
from app.services.initialize_database import DATASET_ROOT

BOM_FLOOR = "bom-t2-l4"
BOM_PREFIX = BOM_FLOOR + "-demo-"
DEMO_PATH = "/api/airports/bom/terminals/bom-t2/floors/bom-t2-l4"
FIXTURE_DATASET = Path(__file__).parent / "fixtures" / "airports" / "fictional" / "dataset.json"

SEED_COUNTS = {
    "airports": 2, "terminals": 2, "floors": 2, "navigation_nodes": 107,
    "navigation_edges": 209, "facility_categories": 28, "facilities": 77,
    "emergency_contacts": 0, "airport_procedures": 0, "feedback_reports": 0,
}


class TemporaryDatabase(TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.db_path = self.root / "test.sqlite3"
        self.engine = create_database_engine(self.db_path)
        self.addCleanup(self.engine.dispose)

    def combined_datasets(self):
        root = self.root / "datasets"
        shutil.copytree(DATASET_ROOT, root)
        fixture = json.loads(FIXTURE_DATASET.read_text(encoding="utf-8"))
        self.write_bundle(root, "fictional", fixture)
        return root

    def write_bundle(self, root, directory, bundle):
        path = root / directory / "dataset.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(bundle), encoding="utf-8")

    def table_counts(self):
        with self.engine.connect() as connection:
            return {
                table: connection.exec_driver_sql(f"SELECT count(*) FROM {table}").scalar_one()
                for table in SEED_COUNTS
            }

    def demo_graph(self):
        with Session(self.engine) as session:
            nodes = list(session.scalars(select(NavigationNode).where(NavigationNode.floor_id == BOM_FLOOR)))
            edges = list(session.scalars(select(NavigationEdge).where(NavigationEdge.airport_id == "bom")))
            facilities = list(session.scalars(
                select(Facility).join(NavigationNode).where(NavigationNode.floor_id == BOM_FLOOR)
            ))
            return nodes, edges, facilities
