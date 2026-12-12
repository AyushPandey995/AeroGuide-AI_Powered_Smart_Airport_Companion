import json
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.main import create_app
from support import BOM_PREFIX, TemporaryDatabase
from test_airport_api import request

ROUTE_PATH = "/api/airports/bom/routes/calculate"
ORIGINS = ("http://localhost:5173", "http://127.0.0.1:5173")
ELIGIBLE = {"eligibility": "eligible_departure", "initial_screening_state": "unscreened"}
WALK = {"start_node_id": BOM_PREFIX + "entrance-a", "destination_node_id": BOM_PREFIX + "landside-west"}
GATE = {"start_node_id": BOM_PREFIX + "entrance-a", "destination_node_id": BOM_PREFIX + "gate-a"}
FICTIONAL_PATH = "/api/airports/test-fictional/routes/calculate"
FICTIONAL_ROUTE = {"start_node_id": "test-fictional-g0", "destination_node_id": "test-fictional-g1"}


class RouteApiTests(TemporaryDatabase, IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.app = create_app(self.engine, self.combined_datasets())
        await self.enterAsyncContext(self.app.router.lifespan_context(self.app))

    async def post(self, payload, path=ROUTE_PATH, origin=None):
        return await request(self.app, path, method="POST", origin=origin, body=json.dumps(payload).encode(),
                             extra_headers=[(b"content-type", b"application/json")])

    async def assert_error(self, payload, status, code, path=ROUTE_PATH, field=None):
        actual_status, body, _ = await self.post(payload, path)
        self.assertEqual(actual_status, status, body)
        self.assertEqual(set(body), {"error"})
        self.assertEqual(body["error"]["code"], code)
        self.assertTrue(body["error"]["message"])
        self.assertEqual(body["error"].get("field"), field)
        return body

    async def test_default_landside_route_response_and_ephemeral_behavior(self):
        fingerprint = (self.db_path.stat().st_mtime_ns, self.db_path.read_bytes())
        status, body, headers = await self.post(WALK, origin=ORIGINS[0])
        self.assertEqual(status, 200, body)
        self.assertEqual(headers[b"access-control-allow-origin"], ORIGINS[0].encode())
        self.assertEqual(body["airport_id"], "bom")
        self.assertEqual(body["start_node_id"], WALK["start_node_id"])
        self.assertEqual(body["destination_node_id"], WALK["destination_node_id"])
        self.assertEqual(body["preference"], "fastest")
        self.assertEqual([node["id"] for node in body["nodes"]], list(WALK.values()))
        self.assertEqual(body["nodes"][0]["terminal_id"], "bom-t2")
        self.assertEqual(body["nodes"][0]["floor_level"], 4)
        self.assertEqual(body["nodes"][0]["floor_verification_status"], "illustrative")
        self.assertEqual(body["edges"][0]["verification_status"], "illustrative")
        self.assertNotIn("airport_id", body["edges"][0])
        self.assertNotIn("latitude", body["nodes"][0])
        self.assertEqual(body["estimated_travel_time_seconds"], 15)
        self.assertIsNone(body["total_distance_m"])
        self.assertEqual(body["distance_status"], "unavailable")
        self.assertEqual(body["accessibility"], {"step_free_status": "unknown"})
        self.assertEqual(body["checkpoints"], [])
        self.assertIn("BOM Terminal 2 — academic demonstration, illustrative and not to scale.", body["warnings"])
        self.assertTrue(any("screening are simulated" in warning for warning in body["warnings"]))
        self.assertEqual([step["type"] for step in body["instructions"]], ["start", "walk", "arrive"])
        self.assertEqual((self.db_path.stat().st_mtime_ns, self.db_path.read_bytes()), fingerprint)

    async def test_gate_route_instructions_and_checkpoint_indexes(self):
        status, body, _ = await self.post(GATE | {"simulation": ELIGIBLE})
        self.assertEqual(status, 200, body)
        self.assertEqual(body["estimated_travel_time_seconds"], sum(edge["cost_seconds"] for edge in body["edges"]))
        checkpoint, = body["checkpoints"]
        edge = body["edges"][checkpoint["edge_index"]]
        self.assertEqual(edge["kind"], "checkpoint")
        self.assertEqual(body["nodes"][checkpoint["node_index"]]["id"], edge["from_node_id"])
        instructions = body["instructions"]
        self.assertEqual([step["type"] for step in instructions], ["start", "walk", "screening", "walk", "arrive"])
        self.assertEqual(instructions[2]["edge_start_index"], checkpoint["edge_index"])
        self.assertIn("simulated screening", instructions[2]["text"])
        covered = [index for step in instructions[1:-1]
                   for index in range(step["edge_start_index"], step["edge_end_index"] + 1)]
        self.assertEqual(covered, list(range(len(body["edges"]))))

    async def test_same_node_response_is_zero_without_accessibility_claim(self):
        status, body, _ = await self.post({
            "start_node_id": WALK["start_node_id"], "destination_node_id": WALK["start_node_id"],
            "preference": "step_free",
        })
        self.assertEqual(status, 200, body)
        self.assertEqual(len(body["nodes"]), 1)
        self.assertEqual(body["edges"], [])
        self.assertEqual(body["estimated_travel_time_seconds"], 0)
        self.assertEqual(body["total_distance_m"], 0)
        self.assertEqual(body["distance_status"], "not_applicable")
        self.assertEqual(body["accessibility"], {"step_free_status": "not_applicable"})
        self.assertEqual([step["type"] for step in body["instructions"]], ["already_there"])

    async def test_step_free_fictional_route_and_measured_distance_status(self):
        with self.engine.begin() as connection:
            connection.execute(text(
                "UPDATE navigation_edges SET distance_m = 12.5, distance_status = 'estimated' "
                "WHERE id = 'test-fictional-elevator'"
            ))
        status, body, _ = await self.post(FICTIONAL_ROUTE | {"preference": "step_free"}, FICTIONAL_PATH)
        self.assertEqual(status, 200, body)
        self.assertEqual(body["edges"][0]["kind"], "elevator")
        self.assertEqual(body["estimated_travel_time_seconds"], 50)
        self.assertEqual(body["total_distance_m"], 12.5)
        self.assertEqual(body["distance_status"], "estimated")
        self.assertEqual(body["accessibility"], {"step_free_status": "yes"})
        self.assertIn("level 1", body["instructions"][1]["text"])

    async def test_invalid_request_fields_are_structured_and_never_echoed(self):
        cases = (
            (WALK | {"start_node_id": " "}, "start_node_id"),
            ({"start_node_id": WALK["start_node_id"]}, "destination_node_id"),
            (WALK | {"preference": "arbitrary-value"}, "preference"),
            (WALK | {"simulation": {"eligibility": "arbitrary-value"}}, "simulation.eligibility"),
            (WALK | {"simulation": {"initial_screening_state": True}}, "simulation.initial_screening_state"),
            (WALK | {"raw_coordinates": [0, 1]}, None),
            (WALK | {"simulation": {"boarding_pass": "synthetic-secret"}}, None),
            (WALK | {"credentials": "synthetic-secret", "passenger_id": "synthetic-id"}, None),
        )
        for payload, field in cases:
            with self.subTest(field=field, keys=payload.keys()):
                body = await self.assert_error(payload, 422, "INVALID_REQUEST", field=field)
                self.assertNotIn("synthetic-secret", str(body))
        for malformed_body in (b"{", b'"\xff"'):
            with self.subTest(malformed_body=malformed_body):
                status, body, _ = await request(
                    self.app, ROUTE_PATH, method="POST", body=malformed_body,
                    extra_headers=[(b"content-type", b"application/json")],
                )
                self.assertEqual(status, 422)
                self.assertEqual(set(body), {"error"})
                self.assertEqual(body["error"]["code"], "INVALID_REQUEST")

    async def test_unknown_airport_and_endpoint_privacy(self):
        await self.assert_error(WALK, 404, "AIRPORT_NOT_FOUND", ROUTE_PATH.replace("/bom/", "/missing/"), "airport_id")
        for path, payload in ((ROUTE_PATH, WALK), (FICTIONAL_PATH, FICTIONAL_ROUTE)):
            public = []
            for endpoint in ("unknown-node", "test-fictional-staff", "test-fictional-g0" if path == ROUTE_PATH
                             else BOM_PREFIX + "entrance-a"):
                public.append(await self.assert_error(
                    payload | {"destination_node_id": endpoint}, 404, "NODE_NOT_FOUND", path, "destination_node_id",
                ))
            self.assertEqual(public, [public[0]] * 3)
        await self.assert_error(WALK | {"start_node_id": "unknown"}, 404, "NODE_NOT_FOUND", field="start_node_id")

    async def test_screening_errors_and_valid_simulated_screened_start(self):
        await self.assert_error(GATE, 403, "SCREENED_ACCESS_REQUIRED")
        await self.assert_error(GATE | {"simulation": ELIGIBLE | {"initial_screening_state": "screened"}},
                                422, "INVALID_SCREENING_STATE", field="simulation.initial_screening_state")
        screened_request = GATE | {"start_node_id": BOM_PREFIX + "screened-entry"}
        await self.assert_error(screened_request | {"simulation": ELIGIBLE}, 422, "INVALID_SCREENING_STATE",
                                field="simulation.initial_screening_state")
        status, body, _ = await self.post(screened_request | {
            "simulation": {"eligibility": "eligible_departure", "initial_screening_state": "screened"},
        })
        self.assertEqual(status, 200, body)
        self.assertEqual(body["checkpoints"], [])
        self.assertTrue(all(node["access_zone"] == "screened" for node in body["nodes"]))

    async def test_disconnected_and_unavailable_preferences(self):
        await self.assert_error(WALK | {"start_node_id": BOM_PREFIX + "exit-a"}, 409, "NO_ROUTE")
        await self.assert_error(WALK | {"preference": "step_free"}, 409, "NO_ROUTE_FOR_PREFERENCE")
        await self.assert_error(WALK | {"preference": "shortest_distance"}, 409, "DISTANCE_UNAVAILABLE", field="preference")

    async def test_unavailable_database_and_invalid_graph_return_generic_error(self):
        with patch("app.routers.routes.load_airport_graph", side_effect=SQLAlchemyError("Private database detail")):
            error = await self.assert_error(WALK, 503, "ROUTING_UNAVAILABLE")
            self.assertNotIn("Private", str(error))
        with self.engine.begin() as connection:
            connection.execute(text("UPDATE navigation_edges SET kind = 'walk' WHERE airport_id = 'bom' AND kind = 'checkpoint'"))
        await self.assert_error(WALK, 503, "ROUTING_UNAVAILABLE")

    async def test_cors_preflight_for_both_approved_origins_and_denial_for_others(self):
        headers = [
            (b"access-control-request-method", b"POST"),
            (b"access-control-request-headers", b"content-type"),
        ]
        for origin in ORIGINS:
            with self.subTest(origin=origin):
                status, _, response_headers = await request(
                    self.app, ROUTE_PATH, method="OPTIONS", origin=origin, extra_headers=headers,
                )
                self.assertEqual(status, 200)
                self.assertEqual(response_headers[b"access-control-allow-origin"], origin.encode())
                self.assertIn(b"POST", response_headers[b"access-control-allow-methods"])
        unapproved = "http://127.0.0.1:5174"
        status, _, response_headers = await request(
            self.app, ROUTE_PATH, method="OPTIONS", origin=unapproved, extra_headers=headers,
        )
        self.assertEqual(status, 400)
        self.assertNotIn(b"access-control-allow-origin", response_headers)
        _, _, response_headers = await self.post(WALK, origin=unapproved)
        self.assertNotIn(b"access-control-allow-origin", response_headers)
