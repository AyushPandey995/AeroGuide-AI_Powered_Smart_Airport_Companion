import json
from math import inf
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch

from sqlalchemy import inspect
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.main import create_app
from app.models import Facility, FacilityCategory, NavigationEdge, NavigationNode
from support import BOM_PREFIX, TemporaryDatabase
from test_airport_api import request
from test_mumbai_routing import reference_costs

START = BOM_PREFIX + "entrance-a"
GATE = BOM_PREFIX + "gate-a"
ELIGIBLE = {"eligibility": "eligible_departure"}
FICTIONAL = "test-fictional"
AMENITY = "test-fixture-amenity"


class FacilitySearchTests(TemporaryDatabase, IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.app = create_app(self.engine, self.combined_datasets())
        await self.enterAsyncContext(self.app.router.lifespan_context(self.app))

    async def post(self, categories=("charging",), *, airport="bom", start=START, **overrides):
        payload = {"start_node_id": start, "category_ids": list(categories), **overrides}
        status, body, _ = await request(self.app, f"/api/airports/{airport}/facilities/nearest",
            method="POST", body=json.dumps(payload).encode(), extra_headers=[(b"content-type", b"application/json")])
        return status, body

    async def page(self, *args, **kwargs):
        status, body = await self.post(*args, **kwargs)
        self.assertEqual(status, 200, body)
        return body

    def assert_error(self, result, status, code):
        self.assertEqual(result[0], status, result[1])
        self.assertEqual(result[1]["error"]["code"], code)

    def add_facilities(self, *facilities):
        with Session(self.engine) as session, session.begin():
            for id_, name, node in facilities:
                session.add(Facility(id=id_, name=name, node_id=node, category_id=AMENITY,
                                     verification_status="illustrative"))

    async def test_category_discovery_is_sorted_public_and_airport_scoped(self):
        with Session(self.engine) as session, session.begin():
            session.add(FacilityCategory(id="private-test", name="Private test"))
            session.flush()
            session.add(Facility(id="private-fixture", name="Private fixture", node_id="test-fictional-staff",
                                 category_id="private-test", verification_status="illustrative"))
        status, bom, _ = await request(self.app, "/api/airports/bom/facility-categories")
        self.assertEqual(status, 200)
        self.assertEqual(len(bom), 28)
        self.assertEqual(bom, sorted(bom, key=lambda category: (category["name"].lower(), category["id"])))
        self.assertIn({"id": "washroom-accessible", "name": "Accessible washroom"}, bom)
        status, fictional, _ = await request(self.app, "/api/airports/test-fictional/facility-categories")
        self.assertEqual(status, 200)
        self.assertEqual(fictional, [{"id": AMENITY, "name": "Fictional test amenity"}])
        status, body, _ = await request(self.app, "/api/airports/missing/facility-categories")
        self.assert_error((status, body), 404, "AIRPORT_NOT_FOUND")

    async def test_mumbai_charging_single_and_multiple_keep_exact_cost_and_checkpoint(self):
        landside = await self.page()
        self.assertEqual([r["facility_name"] for r in landside["results"]], ["Charging Station A"])
        eligible = await self.page(simulation=ELIGIBLE)
        self.assertEqual([(r["facility_name"], r["estimated_travel_time_seconds"], r["checkpoint_required"])
                          for r in eligible["results"]], [("Charging Station A", 55, False), ("Charging Station B", 340, True)])
        self.assertTrue(any("illustrative and not to scale" in warning for warning in eligible["warnings"]))
        for row in eligible["results"]:
            self.assertEqual((row["verification_status"], row["route_verification_status"]), ("illustrative", "illustrative"))
            self.assertEqual((row["total_distance_m"], row["distance_status"]), (None, "unavailable"))

    async def test_mumbai_ranking_matches_independent_permitted_cost_oracle(self):
        nodes, edges, facilities = self.demo_graph()
        zones = {node.id: node.access_zone for node in nodes}
        checkpoints = {facility.node_id for facility in facilities if facility.category_id == "security-checkpoint"}
        categories = sorted({facility.category_id for facility in facilities})
        for eligible in (False, True):
            oracle = reference_costs(nodes, edges, checkpoints, START, eligible=eligible)
            expected = sorted(
                (oracle[(f.node_id, zones[f.node_id] == "screened")], f.name.casefold(), f.id)
                for f in facilities if oracle[(f.node_id, zones[f.node_id] == "screened")] != inf
            )
            observed = []
            for offset in range(0, len(expected), 25):
                page = await self.page(categories, simulation=ELIGIBLE if eligible else {}, limit=25, offset=offset)
                self.assertEqual(page["total_reachable"], len(expected))
                observed.extend((r["estimated_travel_time_seconds"], r["facility_name"].casefold(), r["facility_id"])
                                for r in page["results"])
            self.assertEqual(observed, expected)

    async def test_zero_cost_and_step_free_semantics(self):
        for preference in ("fastest", "step_free"):
            page = await self.page(["entrance"], preference=preference)
            first = page["results"][0]
            self.assertEqual((first["node_id"], first["estimated_travel_time_seconds"]), (START, 0))
            self.assertEqual((first["total_distance_m"], first["distance_status"]), (0, "not_applicable"))
            self.assertEqual(first["accessibility"]["step_free_status"], "not_applicable")
        self.assertEqual(page["total_reachable"], 1)
        self.assert_error(await self.post(preference="step_free"), 409, "NO_ROUTE_FOR_PREFERENCE")
        self.assert_error(await self.post(preference="shortest_distance"), 409, "DISTANCE_UNAVAILABLE")

    async def test_unreachable_and_no_matches_are_distinct_and_do_not_expose_identities(self):
        gates = await self.page(["boarding-gate"])
        self.assertEqual((gates["outcome"], gates["results"], gates["total_reachable"]),
                         ("no_reachable_facilities", [], 0))
        self.assertNotIn("gate-a", json.dumps(gates))
        self.assertNotIn("Boarding Gate", json.dumps(gates))
        none = await self.page([AMENITY])
        self.assertEqual((none["outcome"], none["results"]), ("no_matching_facilities", []))
        screened = await self.page(["entrance"], start=GATE,
            simulation={**ELIGIBLE, "initial_screening_state": "screened"})
        self.assertEqual(screened["outcome"], "no_reachable_facilities")
        self.assert_error(await self.post(start=GATE), 422, "INVALID_SCREENING_STATE")
        self.assert_error(await self.post(simulation={**ELIGIBLE, "initial_screening_state": "screened"}),
                          422, "INVALID_SCREENING_STATE")
        gates_step_free = await self.page(["boarding-gate"], preference="step_free")
        self.assertEqual(gates_step_free["outcome"], "no_reachable_facilities")

    async def test_ties_shared_nodes_duplicate_categories_and_pagination(self):
        self.add_facilities(("test-a-amenity", "Fictional upper-floor Amenity", "test-fictional-g1"),
                            ("test-z-amenity", "z last", "test-fictional-g1"))
        options = {"airport": FICTIONAL, "start": "test-fictional-g0", "limit": 1}
        page_ids = []
        for offset in range(4):
            page = await self.page([AMENITY, AMENITY], offset=offset, **options)
            self.assertEqual((page["outcome"], page["total_reachable"], page["offset"]), ("ok", 3, offset))
            self.assertEqual(page["has_more"], offset < 2)
            if page["results"]:
                self.assertEqual(page["results"][0]["estimated_travel_time_seconds"], 35)
                page_ids.append(page["results"][0]["facility_id"])
        self.assertEqual(page_ids, ["test-a-amenity", "test-fictional-amenity", "test-z-amenity"])
        self.assertEqual(page["results"], [])

    async def test_destination_floor_filters_candidates_not_paths_and_cost_beats_proximity(self):
        with Session(self.engine) as session, session.begin():
            origin = session.get(NavigationNode, "test-fictional-g0")
            for identifier, x in (("near", origin.x + 0.001), ("far", origin.x + 0.2)):
                session.add(NavigationNode(id=identifier, airport_id=FICTIONAL, floor_id=origin.floor_id,
                    label=identifier, x=x, y=origin.y, access_zone="landside"))
            session.flush()
            for id_, start, end, kind, cost in (
                ("costly-walk", origin.id, "near", "walk", 100),
                ("upper-to-ground", "test-fictional-g1", "far", "elevator", 20),
            ):
                session.add(NavigationEdge(id=id_, airport_id=FICTIONAL, from_node_id=start, to_node_id=end,
                    kind=kind, cost_seconds=cost, step_free_status="yes", verification_status="illustrative"))
        self.add_facilities(("near-door", "Near door", "near"), ("far-door", "Far door", "far"))
        args = {"airport": FICTIONAL, "start": "test-fictional-g0",
                "destination_scope": {"terminal_id": "test-fictional-t2", "floor_id": "test-fictional-ground"}}
        for preference, expected in (("fastest", 55), ("step_free", 70)):
            page = await self.page([AMENITY], preference=preference, **args)
            self.assertEqual([(r["facility_id"], r["estimated_travel_time_seconds"]) for r in page["results"]],
                             [("far-door", expected), ("near-door", 100)])
        reverse = await self.page([AMENITY], airport=FICTIONAL, start="near")
        self.assertEqual([r["facility_id"] for r in reverse["results"]], ["near-door"])

    async def test_validation_and_isolation(self):
        for options, status, code in (
            ({"airport": "missing"}, 404, "AIRPORT_NOT_FOUND"),
            ({"start": "missing"}, 404, "NODE_NOT_FOUND"),
            ({"start": "test-fictional-g0"}, 404, "NODE_NOT_FOUND"),
            ({"airport": FICTIONAL, "start": "test-fictional-staff"}, 404, "NODE_NOT_FOUND"),
            ({"categories": ["unknown"]}, 422, "INVALID_FACILITY_CATEGORY"),
            ({"categories": []}, 422, "INVALID_REQUEST"),
            ({"destination_scope": {"terminal_id": "test-fictional-t2"}}, 404, "DESTINATION_SCOPE_NOT_FOUND"),
            ({"destination_scope": {"terminal_id": "bom-t2", "floor_id": "test-fictional-upper"}}, 404, "DESTINATION_SCOPE_NOT_FOUND"),
            ({"destination_scope": {"floor_id": "bom-t2-l4"}}, 422, "INVALID_REQUEST"),
            ({"limit": 26}, 422, "INVALID_REQUEST"), ({"offset": 10001}, 422, "INVALID_REQUEST"),
            ({"preference": "straight_line"}, 422, "INVALID_REQUEST"),
            ({"latitude": 1}, 422, "INVALID_REQUEST"),
        ):
            with self.subTest(options=options):
                self.assert_error(await self.post(**options), status, code)
        with patch("app.routers.facility_search.search_facilities", side_effect=SQLAlchemyError("private details")):
            result = await self.post()
            self.assert_error(result, 503, "ROUTING_UNAVAILABLE")
            self.assertNotIn("private details", json.dumps(result[1]))

    async def test_read_only(self):
        before = self.db_path.read_bytes(), self.db_path.stat().st_mtime_ns
        await self.page(["boarding-gate"], simulation=ELIGIBLE)
        await self.page(["boarding-gate"])
        await request(self.app, "/api/airports/bom/facility-categories")
        self.assertEqual(len(inspect(self.engine).get_table_names()), 12)
        self.assertEqual((self.db_path.read_bytes(), self.db_path.stat().st_mtime_ns), before)
