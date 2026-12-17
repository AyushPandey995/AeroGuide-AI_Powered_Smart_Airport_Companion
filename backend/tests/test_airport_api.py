import json
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch

from sqlalchemy.exc import SQLAlchemyError

from app.main import create_app
from support import DEMO_PATH, TemporaryDatabase


async def request(app, path, method="GET", origin=None, body=b"", extra_headers=()):
    messages = []
    headers = list(extra_headers)
    if origin:
        headers.append((b"origin", origin.encode()))

    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    async def send(message):
        messages.append(message)

    await app({
        "type": "http", "asgi": {"version": "3.0", "spec_version": "2.4"}, "http_version": "1.1",
        "method": method, "scheme": "http", "path": path, "raw_path": path.encode(), "query_string": b"",
        "root_path": "", "headers": headers, "server": ("test", 80), "client": ("test", 12345),
    }, receive, send)
    response = messages[0]
    encoded = b"".join(message.get("body", b"") for message in messages[1:])
    response_headers = dict(response["headers"])
    data = json.loads(encoded) if response_headers.get(b"content-type", b"").startswith(b"application/json") else encoded
    return response["status"], data, response_headers


class AirportApiTests(TemporaryDatabase, IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.app = create_app(self.engine, self.combined_datasets())
        await self.enterAsyncContext(self.app.router.lifespan_context(self.app))

    async def test_existing_health_contract_and_frontend_cors(self):
        origin = "http://127.0.0.1:5173"
        status, health, headers = await request(self.app, "/api/health", origin=origin)
        self.assertEqual(status, 200)
        self.assertEqual(health, {"status": "ok", "database": "connected"})
        self.assertEqual(headers[b"access-control-allow-origin"], origin.encode())
        _, _, other_headers = await request(self.app, "/api/health", origin="http://127.0.0.1:5174")
        self.assertNotIn(b"access-control-allow-origin", other_headers)

    async def test_existing_health_error_returns_503(self):
        with patch("app.main.check_database_connection", side_effect=SQLAlchemyError("Fixture failure")):
            status, body, _ = await request(self.app, "/api/health")
        self.assertEqual(status, 503)
        self.assertEqual(body, {"detail": "Database unavailable"})

    async def test_catalog_endpoints_and_source_fields(self):
        paths_and_counts = {
            "/api/airports": 3,
            "/api/airports/bom/terminals": 1,
            "/api/airports/bom/terminals/bom-t2/floors": 1,
            DEMO_PATH + "/navigation-nodes": 51,
            DEMO_PATH + "/navigation-edges": 99,
            DEMO_PATH + "/facilities": 41,
        }
        for path, count in paths_and_counts.items():
            with self.subTest(path=path):
                status, body, _ = await request(self.app, path)
                self.assertEqual(status, 200)
                self.assertEqual(len(body), count)
                self.assertEqual(len({row["id"] for row in body}), count)
        _, airports, _ = await request(self.app, "/api/airports")
        identity = next(airport for airport in airports if airport["id"] == "bom")
        self.assertEqual(identity["iata_code"], "BOM")
        self.assertIsNotNone(identity["identity_source_url"])
        self.assertIsNotNone(identity["identity_verified_on"])
        _, floors, _ = await request(self.app, "/api/airports/bom/terminals/bom-t2/floors")
        self.assertIn("academic demonstration", floors[0]["label"])
        self.assertEqual(floors[0]["verification_status"], "illustrative")
        self.assertIsNone(floors[0]["verified_on"])
        _, edges, _ = await request(self.app, DEMO_PATH + "/navigation-edges")
        checkpoints = [edge for edge in edges if edge["kind"] == "checkpoint"]
        self.assertEqual(len(checkpoints), 2)
        self.assertTrue(all(edge["from_access_zone"] == "landside" and edge["to_access_zone"] == "screened"
                            and edge["source_url"] for edge in checkpoints))
        _, facilities, _ = await request(self.app, DEMO_PATH + "/facilities")
        self.assertTrue(all(row["airport_id"] == "bom" and row["verification_status"] == "illustrative"
                            and row["category_name"] and row["access_zone"] for row in facilities))

    async def test_airport_and_floor_isolation_and_restricted_filter(self):
        base = "/api/airports/test-fictional/terminals/test-fictional-t2/floors"
        _, floors, _ = await request(self.app, base)
        self.assertEqual({floor["id"] for floor in floors}, {"test-fictional-ground", "test-fictional-upper"})
        _, nodes, _ = await request(self.app, base + "/test-fictional-ground/navigation-nodes")
        self.assertEqual([node["id"] for node in nodes], ["test-fictional-g0"])
        _, facilities, _ = await request(self.app, base + "/test-fictional-ground/facilities")
        self.assertEqual(facilities, [])
        _, upper_facilities, _ = await request(self.app, base + "/test-fictional-upper/facilities")
        self.assertEqual([row["id"] for row in upper_facilities], ["test-fictional-amenity"])
        for floor_id in ("test-fictional-ground", "test-fictional-upper"):
            _, edges, _ = await request(self.app, f"{base}/{floor_id}/navigation-edges")
            self.assertEqual({edge["kind"] for edge in edges}, {"stairs", "elevator", "escalator"})
            self.assertTrue(all(edge["airport_id"] == "test-fictional" for edge in edges))

    async def test_unknown_and_mismatched_identifiers_return_404(self):
        for path in (
            "/api/airports/missing/terminals",
            "/api/airports/bom/terminals/missing/floors",
            "/api/airports/bom/terminals/test-fictional-t2/floors",
            "/api/airports/bom/terminals/bom-t2/floors/test-fictional-ground/facilities",
            "/api/airports/test-fictional/terminals/test-fictional-t3/floors/test-fictional-upper/navigation-nodes",
            DEMO_PATH.replace("bom-t2-l4", "missing") + "/navigation-edges",
        ):
            with self.subTest(path=path):
                status, body, _ = await request(self.app, path)
                self.assertEqual(status, 404)
                self.assertIn("detail", body)

    async def test_catalog_has_no_write_endpoints(self):
        for path in ("/api/airports", DEMO_PATH + "/facilities"):
            for method in ("POST", "PUT", "PATCH", "DELETE"):
                with self.subTest(path=path, method=method):
                    status, _, _ = await request(self.app, path, method=method)
                    self.assertEqual(status, 405)
