import json
import shutil
from hashlib import sha256
from http.cookies import SimpleCookie
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch

from sqlalchemy import inspect, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import create_database_engine
from app.main import create_app
from app.models import AuthSession, Base, User
from app.services.auth import COOKIE_NAME, SESSION_SECONDS, AuthRateLimiter, hash_password, utc_seconds, verify_password
from app.services.initialize_database import DATASET_ROOT, initialize_database
from support import BOM_PREFIX, SEED_COUNTS, TemporaryDatabase
from test_airport_api import request

ORIGIN = "http://127.0.0.1:5173"
OTHER_ORIGIN = "http://127.0.0.1:5174"
PASSWORD = "  temporary café 🛫 password  "
REGISTER = {"full_name": "  Demo Traveller  ", "email": "  Demo.Traveller@EXAMPLE.TEST  ", "password": PASSWORD}
CREDENTIALS = {key: REGISTER[key] for key in ("email", "password")}


def read_cookie(headers):
    cookie = SimpleCookie()
    cookie.load(headers[b"set-cookie"].decode())
    return cookie[COOKIE_NAME]


class AuthTests(TemporaryDatabase, IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.app = create_app(self.engine, allow_insecure_auth_cookie=True)
        await self.enterAsyncContext(self.app.router.lifespan_context(self.app))

    async def call(self, operation, data=None, token=None, origin=ORIGIN, csrf=True, app=None, raw=None,
                   transport=None, extra_headers=()):
        method = "GET" if operation == "me" else "POST"
        headers = [(b"host", b"127.0.0.1:8000")]
        if csrf:
            headers.append((b"x-aeroguide-request", b"1"))
        if token is not None:
            headers.append((b"cookie", f"{COOKIE_NAME}={token}".encode()))
        body = raw if raw is not None else json.dumps(data).encode() if data is not None else b""
        if body:
            headers += [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]
        target = app or self.app

        async def loopback_app(scope, receive, send):
            scope = {**scope, "server": ("127.0.0.1", 8000), "client": ("127.0.0.1", 54321)}
            await target({**scope, **(transport or {})}, receive, send)

        return await request(loopback_app, "/api/auth/" + operation, method=method, origin=origin,
                             extra_headers=[*headers, *extra_headers], body=body)

    def check_error(self, result, status, code):
        actual, body, headers = result
        self.assertEqual(actual, status, body)
        self.assertEqual(body["error"]["code"], code)
        self.assertEqual(headers[b"cache-control"], b"no-store")
        self.assertNotIn(b"set-cookie", headers)

    async def register(self):
        status, body, headers = await self.call("register", REGISTER)
        self.assertEqual(status, 201, body)
        return body, read_cookie(headers)

    async def test_registration_normalizes_account_and_stores_only_hashes(self):
        body, cookie = await self.register()
        self.assertEqual(set(body), {"user", "expires_at"})
        self.assertEqual(set(body["user"]), {"id", "email", "full_name"})
        self.assertEqual(body["user"]["email"], "demo.traveller@example.test")
        self.assertEqual(body["user"]["full_name"], "Demo Traveller")
        self.assertNotIn(cookie.value, json.dumps(body))
        self.assertNotIn(PASSWORD, json.dumps(body))
        with Session(self.engine) as session:
            user = session.get(User, body["user"]["id"])
            record = session.scalar(select(AuthSession))
            self.assertTrue(verify_password(PASSWORD, user.password_hash))
            self.assertNotEqual(user.password_hash, PASSWORD)
            self.assertEqual(record.user_id, user.id)
            self.assertEqual(record.token_hash, sha256(cookie.value.encode()).hexdigest())
            self.assertEqual(record.expires_at, body["expires_at"])
            self.assertEqual(record.expires_at - record.created_at, SESSION_SECONDS)

    async def test_local_and_default_cookie_policy(self):
        _, cookie = await self.register()
        self.assertTrue(cookie["httponly"])
        self.assertEqual(cookie["samesite"], "lax")
        self.assertEqual(cookie["path"], "/")
        self.assertEqual(cookie["max-age"], str(SESSION_SECONDS))
        self.assertFalse(cookie["domain"])
        self.assertFalse(cookie["secure"])
        production = create_app(self.engine)
        status, _, headers = await self.call("login", CREDENTIALS, app=production)
        self.assertEqual(status, 200)
        self.assertTrue(read_cookie(headers)["secure"])

    async def test_duplicate_normalized_email_does_not_issue_new_session(self):
        await self.register()
        self.check_error(await self.call("register", {**REGISTER, "email": "demo.traveller@example.test"}),
                         409, "REGISTRATION_CONFLICT")
        with Session(self.engine) as session:
            self.assertEqual(len(list(session.scalars(select(User)))), 1)
            self.assertEqual(len(list(session.scalars(select(AuthSession)))), 1)

    async def test_local_cookie_exception_requires_loopback_transport_and_http(self):
        await self.register()
        for transport in ({"server": ("192.0.2.1", 8000)}, {"client": ("192.0.2.2", 54321)}, {"scheme": "https"}):
            with self.subTest(transport=transport):
                status, _, headers = await self.call("login", CREDENTIALS, transport=transport)
                self.assertEqual(status, 200)
                self.assertTrue(read_cookie(headers)["secure"])

    async def test_auth_rejects_ambiguous_body_framing(self):
        for header in ((b"transfer-encoding", b"chunked"), (b"content-length", b"10")):
            with self.subTest(header=header[0]):
                self.check_error(await self.call("register", REGISTER, extra_headers=[header]), 422, "INVALID_INPUT")
        with Session(self.engine) as session:
            self.assertIsNone(session.scalar(select(User)))

    async def test_invalid_registration_input_and_malformed_body_do_not_echo_input(self):
        for data in ({**REGISTER, "full_name": " "}, {**REGISTER, "email": "bad@example"},
                     {**REGISTER, "password": "a" * 14}, {**REGISTER, "password": "é" * 257},
                     {**REGISTER, "unexpected": "never-echo-this"}):
            with self.subTest(fields=tuple(data)):
                result = await self.call("register", data)
                self.check_error(result, 422, "INVALID_INPUT")
                self.assertNotIn("never-echo-this", json.dumps(result[1]))
        self.check_error(await self.call("register", raw=b'{"password":"\xff"}'), 422, "INVALID_INPUT")
        self.check_error(await self.call("register", raw=b"x" * 8193), 422, "INVALID_INPUT")

    async def test_unicode_and_spaces_are_preserved_and_long_passwords_work(self):
        password = "  " + "🛫é" * 127
        status, _, _ = await self.call("register", {**REGISTER, "password": password})
        self.assertEqual(status, 201)
        status, _, _ = await self.call("login", {**CREDENTIALS, "password": password})
        self.assertEqual(status, 200)
        self.check_error(await self.call("login", {**CREDENTIALS, "password": password.strip()}),
                         401, "INVALID_CREDENTIALS")

    async def test_login_restoration_and_fixation_protection(self):
        registered, original = await self.register()
        status, result, headers = await self.call("login", CREDENTIALS, token=original.value)
        self.assertEqual(status, 200)
        fresh = read_cookie(headers).value
        self.assertNotEqual(fresh, original.value)
        self.assertNotIn(fresh, json.dumps(result))
        status, restored, _ = await self.call("me", token=fresh)
        self.assertEqual((status, restored), (200, result))
        self.assertEqual(restored["user"], registered["user"])
        self.check_error(await self.call("me", token=original.value), 401, "SESSION_REQUIRED")

    async def test_wrong_credentials_and_unknown_email_are_indistinguishable(self):
        await self.register()
        wrong = await self.call("login", {**CREDENTIALS, "password": "wrong"})
        unknown = await self.call("login", {**CREDENTIALS, "email": "other@example.test"})
        self.check_error(wrong, 401, "INVALID_CREDENTIALS")
        self.assertEqual(wrong[1], unknown[1])

    async def test_expired_session_and_missing_or_malformed_cookie(self):
        registered, cookie = await self.register()
        self.check_error(await self.call("me"), 401, "SESSION_REQUIRED")
        self.check_error(await self.call("me", token="invalid"), 401, "SESSION_REQUIRED")
        with patch("app.services.auth.utc_seconds", return_value=registered["expires_at"]):
            self.check_error(await self.call("me", token=cookie.value), 401, "SESSION_REQUIRED")

    async def test_logout_revokes_server_side_and_clears_cookie(self):
        _, cookie = await self.register()
        status, body, headers = await self.call("logout", token=cookie.value)
        self.assertEqual((status, body), (204, b""))
        self.assertEqual(read_cookie(headers)["max-age"], "0")
        with Session(self.engine) as session:
            self.assertIsNotNone(session.scalar(select(AuthSession.revoked_at)))
        self.check_error(await self.call("me", token=cookie.value), 401, "SESSION_REQUIRED")
        self.assertEqual((await self.call("logout", token=cookie.value))[0], 204)

    async def test_csrf_failures_cover_all_mutations(self):
        for operation, data in (("register", REGISTER), ("login", CREDENTIALS), ("logout", None)):
            for options in ({"origin": None}, {"origin": OTHER_ORIGIN}, {"origin": "null"}, {"csrf": False},
                            {"csrf": False, "extra_headers": [(b"x-aeroguide-request", b"0")]}):
                with self.subTest(operation=operation, options=options):
                    self.check_error(await self.call(operation, data, **options), 403, "UNTRUSTED_REQUEST")

    async def test_credentials_cors_preflight(self):
        headers = [(b"access-control-request-method", b"POST"),
                   (b"access-control-request-headers", b"content-type,x-aeroguide-request")]
        for origin in (ORIGIN, "http://localhost:5173", OTHER_ORIGIN):
            status, _, returned = await request(self.app, "/api/auth/login", method="OPTIONS",
                                                origin=origin, extra_headers=headers)
            if origin == OTHER_ORIGIN:
                self.assertEqual(status, 400)
                self.assertNotIn(b"access-control-allow-origin", returned)
            else:
                self.assertEqual(status, 200)
                self.assertEqual(returned[b"access-control-allow-origin"], origin.encode())
                self.assertEqual(returned[b"access-control-allow-credentials"], b"true")

    async def test_rate_limit_applies_before_hashing_and_resets_after_window(self):
        with patch("app.services.auth.monotonic", return_value=1000) as clock:
            for _ in range(20):
                self.check_error(await self.call("login", {**CREDENTIALS, "email": "bad"}), 422, "INVALID_INPUT")
            limited = await self.call("login", CREDENTIALS)
            self.check_error(limited, 429, "RATE_LIMITED")
            self.assertEqual(limited[2][b"retry-after"], b"60")
            clock.return_value += 60
            self.check_error(await self.call("login", {**CREDENTIALS, "email": "bad"}), 422, "INVALID_INPUT")
        limiter = AuthRateLimiter()
        self.assertTrue(all(limiter.allow("test", "register") for _ in range(8)))
        self.assertFalse(limiter.allow("test", "register"))

    async def test_unexpected_database_error_is_generic(self):
        with patch("app.routers.auth.find_session", side_effect=SQLAlchemyError("internal confidential detail")):
            result = await self.call("me")
        self.check_error(result, 503, "AUTH_UNAVAILABLE")
        self.assertNotIn("confidential", json.dumps(result[1]))

    async def test_guest_navigation_and_account_independent_screening(self):
        route_path = "/api/airports/bom/routes/calculate"
        route = {"start_node_id": BOM_PREFIX + "entrance-a", "destination_node_id": BOM_PREFIX + "gate-a"}
        content_type = (b"content-type", b"application/json")
        self.assertEqual((await request(self.app, "/api/airports"))[0], 200)
        denied = await request(self.app, route_path, "POST", body=json.dumps(route).encode(), extra_headers=[content_type])
        self.assertEqual(denied[0], 403)
        route["simulation"] = {"eligibility": "eligible_departure"}
        body = json.dumps(route).encode()
        status, result, _ = await request(self.app, route_path, "POST", body=body, extra_headers=[content_type])
        self.assertEqual((status, result["estimated_travel_time_seconds"]), (200, 340))
        self.assertTrue(result["checkpoints"])
        with Session(self.engine) as session:
            self.assertIsNone(session.scalar(select(User)))
            self.assertIsNone(session.scalar(select(AuthSession)))
        _, cookie = await self.register()
        del route["simulation"]
        status, result, _ = await request(self.app, route_path, "POST", body=json.dumps(route).encode(),
            extra_headers=[content_type, (b"cookie", f"{COOKIE_NAME}={cookie.value}".encode())])
        self.assertEqual((status, result["error"]["code"]), (403, "SCREENED_ACCESS_REQUIRED"))

    def test_scrypt_salts_and_corrupt_hashes(self):
        first, second = hash_password(PASSWORD), hash_password(PASSWORD)
        self.assertNotEqual(first.split("$")[1], second.split("$")[1])
        self.assertTrue(verify_password(PASSWORD, second))
        self.assertFalse(verify_password(PASSWORD, "scrypt-v1$broken$hash"))


class AuthInitializationTests(TemporaryDatabase):
    def test_upgrade_copy_of_pre_auth_database_preserves_airport_schema_and_records(self):
        # Construct the previous schema and seed values in an isolated file, then copy it.
        initialize_database(self.engine)
        with self.engine.begin() as connection:
            Base.metadata.drop_all(connection, tables=[AuthSession.__table__, User.__table__])
            connection.execute(text("UPDATE airports SET name = 'Existing local name' WHERE id = 'bom'"))
            before = connection.exec_driver_sql("SELECT type, name, sql FROM sqlite_master ORDER BY name").all()
            original_rows = {
                name: connection.exec_driver_sql(f"SELECT * FROM {name} ORDER BY rowid").all() for name in SEED_COUNTS
            }
        self.engine.dispose()
        copy_path = self.root / "copied.sqlite3"
        shutil.copyfile(self.db_path, copy_path)
        upgraded = create_database_engine(copy_path)
        self.addCleanup(upgraded.dispose)
        initialize_database(upgraded, DATASET_ROOT)
        self.assertEqual(set(inspect(upgraded).get_table_names()), set(SEED_COUNTS) | {"users", "auth_sessions"})
        with upgraded.connect() as connection:
            after = connection.exec_driver_sql("SELECT type, name, sql FROM sqlite_master ORDER BY name").all()
            self.assertTrue(set(before).issubset(after))
            for name, rows in original_rows.items():
                self.assertEqual(connection.exec_driver_sql(f"SELECT * FROM {name} ORDER BY rowid").all(), rows)
            self.assertEqual(connection.scalar(text("SELECT count(*) FROM users")), 0)
            self.assertEqual(connection.scalar(text("SELECT count(*) FROM auth_sessions")), 0)
