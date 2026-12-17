import json
from math import inf
from unittest import IsolatedAsyncioTestCase

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.main import create_app
from app.models import Facility, NavigationEdge
from app.services.initialize_database import DATASET_ROOT, initialize_database
from support import BOM_PREFIX, SEED_COUNTS, TemporaryDatabase
from test_airport_api import request


PREFIX = "del-t3-departures-"
PATH = "/api/airports/del"
DATA = json.loads((DATASET_ROOT / "del" / "dataset.json").read_text(encoding="utf-8"))
ELIGIBLE = {"eligibility": "eligible_departure", "initial_screening_state": "unscreened"}
GATES = [f"gate-{side}{number}" for side in ("w", "e") for number in range(1, 4)]


def independent_costs(start, permitted_checkpoints):
    """Bellman-Ford over the authored directed edges, independent of the route engine."""
    costs = {node["id"]: inf for node in DATA["navigation_nodes"]}
    costs[PREFIX + start] = 0
    for _ in range(len(costs) - 1):
        changed = False
        for edge in DATA["navigation_edges"]:
            origin, destination = edge["from_node_id"], edge["to_node_id"]
            if edge["kind"] == "checkpoint" and origin not in permitted_checkpoints:
                continue
            candidate = costs[origin] + edge["cost_seconds"]
            if candidate < costs[destination]:
                costs[destination] = candidate
                changed = True
        if not changed:
            break
    return costs


class DelhiTests(TemporaryDatabase, IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.app = create_app(self.engine)
        await self.enterAsyncContext(self.app.router.lifespan_context(self.app))

    async def post(self, suffix, body):
        status, data, _ = await request(self.app, PATH + suffix, method="POST",
                                        body=json.dumps(body).encode(),
                                        extra_headers=[(b"content-type", b"application/json")])
        return status, data

    async def route(self, start, finish, simulation=None):
        body = {"start_node_id": PREFIX + start, "destination_node_id": PREFIX + finish}
        if simulation:
            body["simulation"] = simulation
        return await self.post("/routes/calculate", body)

    async def test_seed_hierarchy_and_repeatability(self):
        initialize_database(self.engine)
        self.assertEqual(self.table_counts(), SEED_COUNTS)
        status, airports, _ = await request(self.app, "/api/airports")
        self.assertEqual(status, 200)
        self.assertEqual([entry["iata_code"] for entry in airports], ["BOM", "DEL"])
        self.assertEqual(airports[1]["name"], "Indira Gandhi International Airport")
        status, floors, _ = await request(self.app, PATH + "/terminals/del-t3/floors")
        self.assertEqual(status, 200)
        self.assertEqual([floor["id"] for floor in floors], ["del-t3-departures"])
        self.assertEqual(floors[0]["label"], "Departures demonstration area")
        self.assertIsNone(floors[0]["calibration_json"])
        self.assertEqual(floors[0]["verification_status"], "illustrative")
        self.assertNotIn("facility_categories", DATA)
        with Session(self.engine) as session:
            del_facilities = [row for row in session.scalars(select(Facility)) if row.id.startswith(PREFIX)]
            self.assertEqual(len(del_facilities), 36)
            self.assertTrue(all(row.node.airport_id == "del" for row in del_facilities))

    async def test_each_entrance_to_each_gate_matches_independent_oracle(self):
        checkpoints = {PREFIX + "security-west", PREFIX + "security-east"}
        for entrance in ("entrance-west", "entrance-east"):
            costs = independent_costs(entrance, checkpoints)
            for gate in GATES:
                with self.subTest(entrance=entrance, gate=gate):
                    status, route = await self.route(entrance, gate, ELIGIBLE)
                    self.assertEqual(status, 200)
                    self.assertEqual(route["estimated_travel_time_seconds"], costs[PREFIX + gate])
                    self.assertEqual(len(route["checkpoints"]), 1)
                    self.assertEqual(route["distance_status"], "unavailable")
                    self.assertEqual(route["accessibility"]["step_free_status"], "unknown")
                    self.assertEqual((await self.route(entrance, gate, ELIGIBLE))[1], route)
                    self.assertGreaterEqual((await self.route(entrance, gate))[0], 400)

    async def test_both_checkpoint_choices_and_no_bypass(self):
        removed = []
        for origin in ("security-west", "security-east"):
            row = next(edge for edge in DATA["navigation_edges"]
                       if edge["from_node_id"] == PREFIX + origin and edge["kind"] == "checkpoint")
            removed.append(row)
        for live in ((removed[0],), (removed[1],), ()):
            with Session(self.engine) as session, session.begin():
                for row in removed:
                    existing = session.get(NavigationEdge, row["id"])
                    if existing is not None:
                        session.delete(existing)
            with Session(self.engine) as session, session.begin():
                for row in live:
                    session.add(NavigationEdge(**row))
            costs = independent_costs("entrance-west", {row["from_node_id"] for row in live})
            for gate in GATES:
                status, route = await self.route("entrance-west", gate, ELIGIBLE)
                if live:
                    self.assertEqual(status, 200)
                    self.assertEqual(route["estimated_travel_time_seconds"], costs[PREFIX + gate])
                else:
                    self.assertGreaterEqual(status, 400)
                    self.assertEqual(costs[PREFIX + gate], inf)

    async def test_finder_access_and_cross_airport_isolation(self):
        start = {"start_node_id": PREFIX + "entrance-east", "category_ids": ["cafe", "charging"]}
        status, nearby = await self.post("/facilities/nearest", start)
        self.assertEqual(status, 200)
        self.assertEqual([item["facility_name"] for item in nearby["results"]],
                         ["East Hall Café", "Landside Charging Station"])
        status, eligible = await self.post("/facilities/nearest", start | {"simulation": ELIGIBLE})
        self.assertEqual(status, 200)
        costs = independent_costs("entrance-east", {PREFIX + "security-west", PREFIX + "security-east"})
        self.assertEqual([item["facility_name"] for item in eligible["results"]],
                         ["East Hall Café", "Landside Charging Station", "West Pier Charging Station"])
        for item in eligible["results"]:
            self.assertEqual(item["estimated_travel_time_seconds"], costs[item["node_id"]])
            self.assertEqual(item["floor_label"], "Departures demonstration area")
            self.assertEqual(item["checkpoint_required"], item["node_id"] == PREFIX + "west-charge")
            self.assertNotIn("rating", item)
        self.assertGreaterEqual((await self.post("/facilities/nearest",
                                                 start | {"start_node_id": BOM_PREFIX + "entrance-a"}))[0], 400)
        self.assertGreaterEqual((await self.post("/routes/calculate", {
            "start_node_id": start["start_node_id"], "destination_node_id": BOM_PREFIX + "gate-a",
        }))[0], 400)

    async def test_charging_is_ranked_and_screened_correctly_from_both_entrances(self):
        checkpoints = {PREFIX + "security-west", PREFIX + "security-east"}
        for entrance in ("entrance-west", "entrance-east"):
            query = {"start_node_id": PREFIX + entrance, "category_ids": ["charging"]}
            costs = independent_costs(entrance, checkpoints)
            with self.subTest(entrance=entrance):
                status, landside = await self.post("/facilities/nearest", query)
                self.assertEqual(status, 200)
                self.assertEqual([(row["facility_name"], row["estimated_travel_time_seconds"], row["checkpoint_required"])
                                  for row in landside["results"]],
                                 [("Landside Charging Station", costs[PREFIX + "landside-charging"], False)])
                status, eligible = await self.post("/facilities/nearest", query | {"simulation": ELIGIBLE})
                self.assertEqual(status, 200)
                self.assertEqual([(row["facility_name"], row["estimated_travel_time_seconds"], row["checkpoint_required"])
                                  for row in eligible["results"]],
                                 [("Landside Charging Station", costs[PREFIX + "landside-charging"], False),
                                  ("West Pier Charging Station", costs[PREFIX + "west-charge"], True)])
                self.assertLess(costs[PREFIX + "landside-charging"], costs[PREFIX + "west-charge"])
                for destination, simulation, count in (
                    ("landside-charging", None, 0), ("landside-charging", ELIGIBLE, 0), ("west-charge", ELIGIBLE, 1),
                ):
                    status, route = await self.route(entrance, destination, simulation)
                    self.assertEqual(status, 200)
                    self.assertEqual(route["estimated_travel_time_seconds"], costs[PREFIX + destination])
                    self.assertEqual(len(route["checkpoints"]), count)
                self.assertGreaterEqual((await self.route(entrance, "west-charge"))[0], 400)

    async def test_essential_landside_facilities_are_reachable_from_both_entrances(self):
        essentials = {
            "washroom-accessible": "West Hall Accessible Washroom",
            "drinking-water": "East Hall Drinking Water",
            "seating": "Central Hall Seating",
            "atm": "West Hall ATM",
            "information": "Departures Information Desk",
        }
        nodes = {node["id"]: node for node in DATA["navigation_nodes"]}
        for entrance in ("entrance-west", "entrance-east"):
            costs = independent_costs(entrance, set())
            for category, name in essentials.items():
                with self.subTest(entrance=entrance, category=category):
                    status, results = await self.post("/facilities/nearest", {
                        "start_node_id": PREFIX + entrance, "category_ids": [category],
                    })
                    self.assertEqual(status, 200)
                    row, = results["results"]
                    self.assertEqual(row["facility_name"], name)
                    self.assertEqual(nodes[row["node_id"]]["access_zone"], "landside")
                    self.assertFalse(row["checkpoint_required"])
                    self.assertEqual(row["estimated_travel_time_seconds"], costs[row["node_id"]])
                    status, route = await self.route(entrance, row["node_id"].removeprefix(PREFIX))
                    self.assertEqual(status, 200)
                    self.assertEqual(route["checkpoints"], [])
